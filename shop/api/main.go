// 注文 API。テーブルの作成もここが受け持つ。
package main

import (
	"context"
	_ "embed"
	"encoding/json"
	"errors"
	"fmt"
	"log"
	"net/http"
	"net/mail"
	"os"
	"os/signal"
	"slices"
	"strings"
	"syscall"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/redis/go-redis/v9"
)

//go:embed schema.sql
var schema string

type server struct {
	db          *pgxpool.Pool
	queue       *redis.Client
	shippingURL string
	httpClient  *http.Client
}

type product struct {
	ID    int    `json:"id"`
	Name  string `json:"name"`
	Price int    `json:"price"`
	Stock int    `json:"stock"`
}

type orderItem struct {
	ProductID int `json:"productId"`
	Quantity  int `json:"quantity"`
}

type orderRequest struct {
	Email      string      `json:"email"`
	Prefecture int         `json:"prefecture"`
	Items      []orderItem `json:"items"`
}

// 利用者にそのまま返してよいエラー
type userError struct {
	status  int
	message string
}

func (e userError) Error() string { return e.message }

func main() {
	ctx, stop := signal.NotifyContext(context.Background(), syscall.SIGTERM, os.Interrupt)
	defer stop()

	db, err := pgxpool.New(ctx, mustEnv("DATABASE_URL"))
	if err != nil {
		log.Fatalf("DATABASE_URL を読めません: %v", err)
	}
	defer db.Close()

	redisOptions, err := redis.ParseURL(mustEnv("REDIS_URL"))
	if err != nil {
		log.Fatalf("REDIS_URL を読めません: %v", err)
	}

	app := &server{
		db:          db,
		queue:       redis.NewClient(redisOptions),
		shippingURL: strings.TrimRight(mustEnv("SHIPPING_URL"), "/"),
		httpClient:  &http.Client{Timeout: 3 * time.Second},
	}

	if err := migrate(ctx, db); err != nil {
		log.Fatalf("テーブルを作れません: %v", err)
	}

	mux := http.NewServeMux()
	mux.HandleFunc("GET /healthz", app.health)
	mux.HandleFunc("GET /products", app.listProducts)
	mux.HandleFunc("POST /orders", app.createOrder)

	port := os.Getenv("PORT")
	if port == "" {
		port = "8080"
	}
	httpServer := &http.Server{Addr: ":" + port, Handler: stripAPIPrefix(mux), ReadHeaderTimeout: 5 * time.Second}

	go func() {
		<-ctx.Done()
		shutdownCtx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
		defer cancel()
		_ = httpServer.Shutdown(shutdownCtx)
	}()

	log.Printf("Listening on port %s", port)
	if err := httpServer.ListenAndServe(); !errors.Is(err, http.ErrServerClosed) {
		log.Fatal(err)
	}
}

func mustEnv(name string) string {
	value := os.Getenv(name)
	if value == "" {
		log.Fatalf("環境変数 %s がありません", name)
	}
	return value
}

// ルートのパス (/api) が付いたまま届いても、外れて届いても動くようにする
func stripAPIPrefix(next http.Handler) http.Handler {
	stripped := http.StripPrefix("/api", next)
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if strings.HasPrefix(r.URL.Path, "/api/") {
			stripped.ServeHTTP(w, r)
			return
		}
		next.ServeHTTP(w, r)
	})
}

// DB の起動を待ってからテーブルを作る
func migrate(ctx context.Context, db *pgxpool.Pool) error {
	var err error
	for attempt := 1; attempt <= 30; attempt++ {
		if _, err = db.Exec(ctx, schema); err == nil {
			return nil
		}
		log.Printf("DB を待っています (%d/30): %v", attempt, err)
		select {
		case <-ctx.Done():
			return ctx.Err()
		case <-time.After(2 * time.Second):
		}
	}
	return err
}

func writeJSON(w http.ResponseWriter, status int, body any) {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(body)
}

func writeError(w http.ResponseWriter, err error) {
	var known userError
	if errors.As(err, &known) {
		writeJSON(w, known.status, map[string]string{"error": known.message})
		return
	}
	log.Printf("内部エラー: %v", err)
	writeJSON(w, http.StatusInternalServerError, map[string]string{"error": "処理に失敗しました"})
}

func (s *server) health(w http.ResponseWriter, r *http.Request) {
	if err := s.db.Ping(r.Context()); err != nil {
		writeError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, map[string]string{"status": "ok"})
}

func (s *server) listProducts(w http.ResponseWriter, r *http.Request) {
	rows, err := s.db.Query(r.Context(), "SELECT id, name, price, stock FROM products ORDER BY id")
	if err != nil {
		writeError(w, err)
		return
	}
	products, err := pgx.CollectRows(rows, pgx.RowToStructByPos[product])
	if err != nil {
		writeError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, products)
}

// 入力を確かめ、同じ商品をまとめて商品 ID 順にする (ロックの順番をそろえてデッドロックを防ぐ)
func validate(request orderRequest) ([]orderItem, error) {
	address, err := mail.ParseAddress(request.Email)
	if err != nil || address.Address != request.Email {
		return nil, userError{400, "メールアドレスが正しくありません"}
	}
	if request.Prefecture < 1 || request.Prefecture > 47 {
		return nil, userError{400, "都道府県を選んでください"}
	}
	if len(request.Items) == 0 || len(request.Items) > 20 {
		return nil, userError{400, "商品を 1〜20 種類選んでください"}
	}

	quantities := map[int]int{}
	for _, item := range request.Items {
		if item.Quantity < 1 || item.Quantity > 99 {
			return nil, userError{400, "数量は 1〜99 にしてください"}
		}
		quantities[item.ProductID] += item.Quantity
	}

	items := make([]orderItem, 0, len(quantities))
	for id, quantity := range quantities {
		items = append(items, orderItem{id, quantity})
	}
	slices.SortFunc(items, func(a, b orderItem) int { return a.ProductID - b.ProductID })
	return items, nil
}

// 送料は内部の送料サービス (Rust) に聞く
func (s *server) shippingFee(ctx context.Context, prefecture, subtotal int) (int, error) {
	url := fmt.Sprintf("%s/fee?prefecture=%d&subtotal=%d", s.shippingURL, prefecture, subtotal)
	request, err := http.NewRequestWithContext(ctx, http.MethodGet, url, nil)
	if err != nil {
		return 0, err
	}
	response, err := s.httpClient.Do(request)
	if err != nil {
		return 0, fmt.Errorf("送料サービスに接続できません: %w", err)
	}
	defer response.Body.Close()
	if response.StatusCode != http.StatusOK {
		return 0, fmt.Errorf("送料サービスが %d を返しました", response.StatusCode)
	}
	var body struct {
		Fee int `json:"fee"`
	}
	err = json.NewDecoder(response.Body).Decode(&body)
	return body.Fee, err
}

func (s *server) createOrder(w http.ResponseWriter, r *http.Request) {
	var request orderRequest
	if err := json.NewDecoder(http.MaxBytesReader(w, r.Body, 64<<10)).Decode(&request); err != nil {
		writeError(w, userError{400, "リクエストを読めません"})
		return
	}
	items, err := validate(request)
	if err != nil {
		writeError(w, err)
		return
	}

	id, total, err := s.saveOrder(r.Context(), request, items)
	if err != nil {
		writeError(w, err)
		return
	}

	// 積めなくても注文は成立している。ワーカーが未処理の注文を定期的に拾う。
	if err := s.queue.LPush(r.Context(), "orders", id).Err(); err != nil {
		log.Printf("注文 %d をキューに積めません: %v", id, err)
	}
	writeJSON(w, http.StatusCreated, map[string]int{"orderId": id, "total": total})
}

func (s *server) saveOrder(ctx context.Context, request orderRequest, items []orderItem) (int, int, error) {
	tx, err := s.db.Begin(ctx)
	if err != nil {
		return 0, 0, err
	}
	defer tx.Rollback(ctx) // Commit 後は何もしない

	subtotal := 0
	prices := make([]int, len(items))
	for i, item := range items {
		// 在庫の確認と引き当てを 1 文で行い、売り越しを防ぐ
		err := tx.QueryRow(ctx,
			"UPDATE products SET stock = stock - $2 WHERE id = $1 AND stock >= $2 RETURNING price",
			item.ProductID, item.Quantity).Scan(&prices[i])
		if errors.Is(err, pgx.ErrNoRows) {
			return 0, 0, userError{409, "在庫が足りない商品があります"}
		}
		if err != nil {
			return 0, 0, err
		}
		subtotal += prices[i] * item.Quantity
	}

	fee, err := s.shippingFee(ctx, request.Prefecture, subtotal)
	if err != nil {
		return 0, 0, err
	}

	var orderID int
	err = tx.QueryRow(ctx,
		`INSERT INTO orders (email, prefecture, shipping_fee, total)
		 VALUES ($1, $2, $3, $4) RETURNING id`,
		request.Email, request.Prefecture, fee, subtotal+fee).Scan(&orderID)
	if err != nil {
		return 0, 0, err
	}
	for i, item := range items {
		_, err := tx.Exec(ctx,
			"INSERT INTO order_items (order_id, product_id, quantity, unit_price) VALUES ($1, $2, $3, $4)",
			orderID, item.ProductID, item.Quantity, prices[i])
		if err != nil {
			return 0, 0, err
		}
	}
	return orderID, subtotal + fee, tx.Commit(ctx)
}
