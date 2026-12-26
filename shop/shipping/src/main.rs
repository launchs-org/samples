//! 送料を計算する内部サービス。標準ライブラリだけで書いている。
//! 公開せず、同じプロジェクトの API からサービス経由で呼ぶ。

use std::env;
use std::io::{BufRead, BufReader, Read, Write};
use std::net::{TcpListener, TcpStream};
use std::thread;
use std::time::Duration;

const FREE_SHIPPING_FROM: u32 = 10_000;

/// prefecture は JIS の都道府県コード (1=北海道, 47=沖縄)
fn shipping_fee(prefecture: u8, subtotal: u32) -> Option<u32> {
    match prefecture {
        47 => Some(1_500), // 沖縄は送料無料の対象外
        1..=46 if subtotal >= FREE_SHIPPING_FROM => Some(0),
        1 => Some(1_200),
        2..=46 => Some(700),
        _ => None,
    }
}

/// "/fee?prefecture=13&subtotal=5000" のようなパスを処理して (ステータス, 本文) を返す
fn handle(path: &str) -> (&'static str, String) {
    let (route, query) = path.split_once('?').unwrap_or((path, ""));
    let param = |name: &str| {
        query
            .split('&')
            .filter_map(|pair| pair.split_once('='))
            .find(|(key, _)| *key == name)
            .map(|(_, value)| value)
    };

    match route {
        "/healthz" => ("200 OK", r#"{"status":"ok"}"#.to_string()),
        "/fee" => {
            let prefecture = param("prefecture").and_then(|v| v.parse::<u8>().ok());
            let subtotal = param("subtotal").and_then(|v| v.parse::<u32>().ok());
            match (prefecture, subtotal) {
                (Some(p), Some(s)) => match shipping_fee(p, s) {
                    Some(fee) => ("200 OK", format!(r#"{{"fee":{fee}}}"#)),
                    None => ("400 Bad Request", r#"{"error":"unknown prefecture"}"#.to_string()),
                },
                _ => ("400 Bad Request", r#"{"error":"invalid parameters"}"#.to_string()),
            }
        }
        _ => ("404 Not Found", r#"{"error":"not found"}"#.to_string()),
    }
}

fn serve(mut stream: TcpStream) -> std::io::Result<()> {
    stream.set_read_timeout(Some(Duration::from_secs(5)))?;
    stream.set_write_timeout(Some(Duration::from_secs(5)))?;

    // ヘッダーを読み切ってから応答する (8 KiB まで)
    let mut reader = BufReader::new((&stream).take(8 * 1024));
    let mut request_line = String::new();
    reader.read_line(&mut request_line)?;
    let mut header = String::new();
    while reader.read_line(&mut header)? > 0 && header != "\r\n" {
        header.clear();
    }

    let path = request_line.split_whitespace().nth(1).unwrap_or("");
    let (status, body) = handle(path);
    write!(
        stream,
        "HTTP/1.1 {status}\r\nContent-Type: application/json\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{body}",
        body.len()
    )
}

fn main() -> std::io::Result<()> {
    let port = env::var("PORT").unwrap_or_else(|_| "8080".to_string());
    let listener = TcpListener::bind(format!("0.0.0.0:{port}"))?;
    println!("Listening on port {port}");

    for stream in listener.incoming() {
        match stream {
            Ok(stream) => {
                thread::spawn(move || {
                    if let Err(error) = serve(stream) {
                        eprintln!("接続の処理に失敗: {error}");
                    }
                });
            }
            Err(error) => eprintln!("接続を受け付けられません: {error}"),
        }
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn fee_depends_on_region_and_amount() {
        assert_eq!(shipping_fee(13, 9_999), Some(700));
        assert_eq!(shipping_fee(13, 10_000), Some(0));
        assert_eq!(shipping_fee(1, 100), Some(1_200));
        assert_eq!(shipping_fee(47, 50_000), Some(1_500));
        assert_eq!(shipping_fee(0, 100), None);
        assert_eq!(shipping_fee(48, 100_000), None);
    }

    #[test]
    fn handles_requests() {
        assert_eq!(handle("/fee?prefecture=13&subtotal=100").1, r#"{"fee":700}"#);
        assert_eq!(handle("/fee?prefecture=x&subtotal=100").0, "400 Bad Request");
        assert_eq!(handle("/nope").0, "404 Not Found");
    }
}
