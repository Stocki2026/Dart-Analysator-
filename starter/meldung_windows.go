package main

import (
	"syscall"
	"unsafe"
)

func meldung(text string) {
	t, _ := syscall.UTF16PtrFromString(text)
	n, _ := syscall.UTF16PtrFromString("Dartwurf-Analysator")
	syscall.NewLazyDLL("user32.dll").NewProc("MessageBoxW").Call(0, uintptr(unsafe.Pointer(t)), uintptr(unsafe.Pointer(n)), 0x40)
}
