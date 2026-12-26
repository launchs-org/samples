import java.io.IOException;
import java.net.URI;
import java.net.URLDecoder;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardCopyOption;
import java.sql.Connection;
import java.sql.DriverManager;
import java.sql.PreparedStatement;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.time.LocalDate;
import java.time.ZoneId;

/**
 * 前日 (日本時間) の売上を商品ごとに集計し、共有ボリュームに CSV を書く日次ジョブ。
 * REPORT_DATE (YYYY-MM-DD) を指定すると、その日を作り直せる。
 */
public class SalesReport {

    public static void main(String[] args) throws SQLException, IOException {
        String dateText = System.getenv("REPORT_DATE");
        LocalDate date = dateText == null || dateText.isBlank()
                ? LocalDate.now(ZoneId.of("Asia/Tokyo")).minusDays(1)
                : LocalDate.parse(dateText);
        Path directory = Path.of(System.getenv().getOrDefault("REPORT_DIR", "/data/reports"));

        // 例外はそのまま投げる (終了コードが 0 以外になる)
        try (Connection connection = connect(System.getenv("DATABASE_URL"))) {
            write(directory, date, buildCsv(connection, date));
        }
    }

    /** postgres://user:pass@host:port/db を JDBC の接続にする */
    static Connection connect(String databaseUrl) throws SQLException {
        if (databaseUrl == null) {
            throw new IllegalStateException("環境変数 DATABASE_URL がありません");
        }
        URI uri = URI.create(databaseUrl);
        String[] userInfo = uri.getRawUserInfo().split(":", 2);
        int port = uri.getPort() == -1 ? 5432 : uri.getPort();
        String jdbcUrl = "jdbc:postgresql://" + uri.getHost() + ":" + port + uri.getPath();
        return DriverManager.getConnection(jdbcUrl, decode(userInfo[0]), decode(userInfo[1]));
    }

    static String decode(String value) {
        return URLDecoder.decode(value.replace("+", "%2B"), StandardCharsets.UTF_8);
    }

    static String buildCsv(Connection connection, LocalDate date) throws SQLException {
        String sql = """
                SELECT p.id, p.name, SUM(i.quantity), SUM(i.quantity * i.unit_price)
                FROM orders o
                JOIN order_items i ON i.order_id = o.id
                JOIN products p ON p.id = i.product_id
                WHERE o.status IN ('confirmed', 'shipped')
                  AND (o.created_at AT TIME ZONE 'Asia/Tokyo')::date = ?::date
                GROUP BY p.id, p.name
                ORDER BY p.id
                """;
        // 先頭の BOM は Excel で文字化けしないため
        StringBuilder csv = new StringBuilder("\uFEFF商品ID,商品名,数量,売上\r\n");
        try (PreparedStatement statement = connection.prepareStatement(sql)) {
            statement.setString(1, date.toString());
            try (ResultSet rows = statement.executeQuery()) {
                while (rows.next()) {
                    csv.append(rows.getInt(1)).append(',')
                            .append('"').append(rows.getString(2).replace("\"", "\"\"")).append("\",")
                            .append(rows.getLong(3)).append(',')
                            .append(rows.getLong(4)).append("\r\n");
                }
            }
        }
        return csv.toString();
    }

    /** 書きかけのファイルが見えないよう、別名で書いてから置き換える */
    static void write(Path directory, LocalDate date, String csv) throws IOException {
        Files.createDirectories(directory);
        Path target = directory.resolve("sales-" + date + ".csv");
        Path temporary = directory.resolve("sales-" + date + ".csv.tmp");
        Files.writeString(temporary, csv);
        Files.move(temporary, target, StandardCopyOption.REPLACE_EXISTING, StandardCopyOption.ATOMIC_MOVE);
        System.out.println(target + " を書きました");
    }
}
