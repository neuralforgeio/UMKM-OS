package handler

import (
	"encoding/json"
	"io"
	"net/http"
)

// Format response konsisten untuk semua endpoint:
// sukses -> {"success":true,"data":...}
// gagal  -> {"success":false,"error":{"message":"..."}}
type Envelope struct {
	Success bool        `json:"success"`
	Data    interface{} `json:"data,omitempty"`
	Error   *APIError   `json:"error,omitempty"`
}

type APIError struct {
	Message string `json:"message"`
}

// batasBacaTubuh: semua Decode dibatasi 1 MB supaya tubuh permintaan
// raksasa (mis. gambar tanda tangan base64 yang salah kirim) ditolak
// di pintu, bukan menggembungkan memori proses kasir.
const batasBacaTubuh = 1 << 20

func JSON(w http.ResponseWriter, status int, v interface{}) {
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(v)
}

func OK(w http.ResponseWriter, data interface{}) {
	JSON(w, http.StatusOK, Envelope{Success: true, Data: data})
}

func Created(w http.ResponseWriter, data interface{}) {
	JSON(w, http.StatusCreated, Envelope{Success: true, Data: data})
}

func Err(w http.ResponseWriter, status int, msg string) {
	JSON(w, status, Envelope{Success: false, Error: &APIError{Message: msg}})
}

func Decode(r *http.Request, v interface{}) error {
	// r.Response wajib non-nil agar MaxBytesReader bisa menutup koneksi
	// saat tubuh melebihi batas; pemanggil cukup membaca error dari
	// Decode.
	tubuh := http.MaxBytesReader(nil, r.Body, batasBacaTubuh)
	return json.NewDecoder(tubuh).Decode(v)
}

// BacaTubuhTerbatas: untuk handler yang butuh bytes mentah (mis. unggahan
// foto) dengan batasnya sendiri — bukan pintu Decode JSON.
func BacaTubuhTerbatas(w http.ResponseWriter, r *http.Request, maks int64) ([]byte, error) {
	return io.ReadAll(http.MaxBytesReader(w, r.Body, maks))
}
