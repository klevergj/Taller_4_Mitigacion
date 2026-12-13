package main

import (
	"fmt"
	"net/http"
	"strings"
	"sync"
	"unicode"
	"unicode/utf8"

	"github.com/labstack/echo"
	"github.com/labstack/echo/middleware"
)

const maxCommentLength = 1000

type storedComments struct {
	Text []string `json:"comments"`
}

type incommingComment struct {
	Text string `json:"comment"`
}

var (
	comments   = storedComments{Text: []string{}}
	commentsMu sync.RWMutex
)

// validateComment validates UTF-8 integrity, length bounds, and rejects control bytes.
func validateComment(raw string) (string, error) {
	if !utf8.ValidString(raw) {
		return "", fmt.Errorf("comment must be valid UTF-8")
	}

	trimmed := strings.TrimSpace(raw)
	if trimmed == "" {
		return "", fmt.Errorf("comment cannot be empty")
	}

	if utf8.RuneCountInString(trimmed) > maxCommentLength {
		return "", fmt.Errorf("comment exceeds maximum length of %d characters", maxCommentLength)
	}

	for _, r := range trimmed {
		if r == 0 || (unicode.IsControl(r) && r != '\n' && r != '\r' && r != '\t') {
			return "", fmt.Errorf("comment contains invalid control characters")
		}
	}

	return trimmed, nil
}

// securityHeaders adds defense-in-depth HTTP headers to prevent MIME sniffing and framing.
func securityHeaders(next echo.HandlerFunc) echo.HandlerFunc {
	return func(c echo.Context) error {
		res := c.Response()
		res.Header().Set("X-Content-Type-Options", "nosniff")
		res.Header().Set("X-Frame-Options", "DENY")
		res.Header().Set("Content-Security-Policy", "default-src 'none'; frame-ancestors 'none'")
		return next(c)
	}
}

// GetComments returns the existing comments.
func GetComments(c echo.Context) error {
	commentsMu.RLock()
	copied := make([]string, len(comments.Text))
	copy(copied, comments.Text)
	commentsMu.RUnlock()

	fmt.Println("Retrieved comments with success")

	return c.JSON(http.StatusOK, storedComments{Text: copied})
}

// PostComments receives a new comment, validates it, and stores it.
func PostComments(c echo.Context) error {
	var incomingComment incommingComment

	if err := c.Bind(&incomingComment); err != nil {
		fmt.Println(err.Error())

		return c.JSON(http.StatusBadRequest,
			map[string]string{"result": "fail", "message": "Invalid request payload"})
	}

	cleanComment, err := validateComment(incomingComment.Text)
	if err != nil {
		return c.JSON(http.StatusBadRequest,
			map[string]string{"result": "fail", "message": err.Error()})
	}

	commentsMu.Lock()
	comments.Text = append(comments.Text, cleanComment)
	commentsMu.Unlock()

	fmt.Println("New comment added")

	return c.JSON(http.StatusOK,
		map[string]string{"result": "success", "message": "New comment added"})
}

// Healthcheck returns WORKING if the API is up.
func Healthcheck(c echo.Context) error {
	return c.String(http.StatusOK, "WORKING")
}

func main() {
	e := echo.New()
	e.HideBanner = true
	e.Use(securityHeaders)

	DefaultCORSConfig := middleware.CORSConfig{
		AllowOrigins: []string{
			"http://localhost:3000",
			"http://localhost:10007",
			"http://127.0.0.1:3000",
			"http://127.0.0.1:10007",
		},
		AllowMethods: []string{http.MethodGet, http.MethodHead, http.MethodPost, http.MethodOptions},
	}
	e.Use(middleware.CORSWithConfig(DefaultCORSConfig))

	e.GET("/healthcheck", Healthcheck)

	e.GET("/comments", GetComments)
	e.POST("/comments", PostComments)

	e.Logger.Fatal(e.Start(":10017"))
}
