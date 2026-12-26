// 監視対象の状態を返すステータスページ。標準ライブラリだけで書いている。
package main

import (
	"context"
	"html/template"
	"log"
	"net/http"
	"os"
	"strings"
	"sync"
	"time"
)

type result struct {
	URL    string
	OK     bool
	Millis int64
}

type monitor struct {
	urls    []string
	mutex   sync.RWMutex
	results []result
	checked time.Time
}

var client = &http.Client{Timeout: 5 * time.Second}

func check(url string) result {
	startedAt := time.Now()
	response, err := client.Get(url)
	if err != nil {
		return result{URL: url}
	}
	response.Body.Close()
	return result{URL: url, OK: response.StatusCode < 400, Millis: time.Since(startedAt).Milliseconds()}
}

// アクセスのたびに外へ問い合わせないよう、裏で定期的に調べて結果を持っておく
func (m *monitor) refresh() {
	results := make([]result, len(m.urls))
	var wait sync.WaitGroup
	for i, url := range m.urls {
		wait.Add(1)
		go func() {
			defer wait.Done()
			results[i] = check(url)
		}()
	}
	wait.Wait()

	m.mutex.Lock()
	defer m.mutex.Unlock()
	m.results, m.checked = results, time.Now()
}

var page = template.Must(template.New("status").Parse(`<!doctype html>
<html lang="ja"><meta charset="utf-8"><title>ステータス</title>
<h1>サービスの状態</h1>
<ul>{{range .Results}}
  <li>{{if .OK}}正常 ({{.Millis}}ms){{else}}異常{{end}}: {{.URL}}</li>{{end}}
</ul>
<p>確認時刻: {{.Checked}}</p>`))

func (m *monitor) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	if r.URL.Path == "/healthz" {
		_, _ = w.Write([]byte("ok"))
		return
	}
	m.mutex.RLock()
	defer m.mutex.RUnlock()
	w.Header().Set("Content-Type", "text/html; charset=utf-8")
	jst := time.FixedZone("JST", 9*60*60)
	err := page.Execute(w, map[string]any{
		"Results": m.results,
		"Checked": m.checked.In(jst).Format("2006-01-02 15:04:05"),
	})
	if err != nil {
		log.Print(err)
	}
}

func main() {
	targets := os.Getenv("TARGET_URLS")
	if targets == "" {
		targets = "https://example.com"
	}
	port := os.Getenv("PORT")
	if port == "" {
		port = "8080"
	}

	m := &monitor{}
	for _, url := range strings.Split(targets, ",") {
		if url = strings.TrimSpace(url); url != "" {
			m.urls = append(m.urls, url)
		}
	}
	m.refresh()
	go func() {
		for range time.Tick(time.Minute) {
			m.refresh()
		}
	}()

	server := &http.Server{Addr: ":" + port, Handler: m, ReadHeaderTimeout: 5 * time.Second}
	log.Printf("Listening on port %s", port)
	go func() {
		if err := server.ListenAndServe(); err != http.ErrServerClosed {
			log.Fatal(err)
		}
	}()

	waitForSignal()
	ctx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
	defer cancel()
	_ = server.Shutdown(ctx)
}
