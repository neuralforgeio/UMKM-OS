//go:build windows

package backup

import "os"

func kunciFlock(f *os.File) {}

func bukaKunciFlock(f *os.File) {}
