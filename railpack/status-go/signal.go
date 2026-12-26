package main

import (
	"os"
	"os/signal"
	"syscall"
)

// 停止や再デプロイのときの SIGTERM を待つ
func waitForSignal() {
	signals := make(chan os.Signal, 1)
	signal.Notify(signals, syscall.SIGTERM, os.Interrupt)
	<-signals
}
