//go:build !windows

package backup

import (
	"os"
	"syscall"
)

func kunciFlock(f *os.File) {
	if f != nil {
		_ = syscall.Flock(int(f.Fd()), syscall.LOCK_EX)
	}
}

func bukaKunciFlock(f *os.File) {
	if f != nil {
		_ = syscall.Flock(int(f.Fd()), syscall.LOCK_UN)
	}
}
