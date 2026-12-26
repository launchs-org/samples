# 在庫が少ない商品を担当者にメールする定時ジョブ。該当がなければ何もしない。
require "net/smtp"
require "pg"

threshold = Integer(ENV.fetch("STOCK_THRESHOLD", "10"))
mail_to = ENV.fetch("ALERT_MAIL_TO", "staff@example.com")
mail_from = ENV.fetch("MAIL_FROM", "shop@example.com")

connection = PG.connect(ENV.fetch("DATABASE_URL"))
products = connection.exec_params(
  "SELECT name, stock FROM products WHERE stock <= $1 ORDER BY stock, id",
  [threshold]
).to_a
connection.close

if products.empty?
  puts "在庫が #{threshold} 以下の商品はありません"
  exit 0
end

lines = products.map { |product| "- #{product['name']}: 残り #{product['stock']}" }
subject = "在庫が少ない商品が #{products.size} 件あります"
message = <<~MAIL
  From: #{mail_from}
  To: #{mail_to}
  Subject: =?UTF-8?B?#{[subject].pack("m0")}?=
  MIME-Version: 1.0
  Content-Type: text/plain; charset=UTF-8
  Content-Transfer-Encoding: 8bit

  #{lines.join("\n")}
MAIL

Net::SMTP.start(ENV.fetch("SMTP_HOST"), Integer(ENV.fetch("SMTP_PORT", "1025"))) do |smtp|
  smtp.send_message(message, mail_from, mail_to)
end
puts lines
puts "#{mail_to} に通知しました"
