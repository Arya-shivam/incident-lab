package main

import (
	"embed"
	"io/fs"
	"log/slog"
	"net/http"
	"os"
	"path/filepath"
	"strconv"

	"github.com/wailsapp/wails/v3/pkg/application"
	"incidentlab/desktop/internal/ai"
	"incidentlab/desktop/internal/catalog"
	"incidentlab/desktop/internal/runner"
	"incidentlab/desktop/internal/store"
	"incidentlab/desktop/internal/update"
	"incidentlab/desktop/internal/workbench"
)

//go:embed all:frontend/dist assets/catalog.json assets/workbench.tar.gz
var assets embed.FS

//go:embed assets/appicon.png
var appIcon []byte

func main() {
	if len(os.Args) == 4 && os.Args[1] == "--apply-update" {
		pid, err := strconv.ParseUint(os.Args[3], 10, 32)
		if err == nil && pid != 0 {
			err = update.Apply(os.Args[2], uint32(pid))
		}
		if err != nil {
			exe, _ := os.Executable()
			_ = os.WriteFile(filepath.Join(filepath.Dir(exe), "update-error.txt"), []byte(err.Error()), 0600)
			os.Exit(1)
		}
		return
	}
	if err := run(); err != nil {
		slog.Error("desktop startup failed", "error", err)
		os.Exit(1)
	}
}

func run() error {
	data, err := assets.ReadFile("assets/catalog.json")
	if err != nil {
		return err
	}
	service, err := catalog.Load(data)
	if err != nil {
		return err
	}
	frontend, err := fs.Sub(assets, "frontend/dist")
	if err != nil {
		return err
	}
	cache, err := os.UserCacheDir()
	if err != nil {
		return err
	}
	userStore, err := store.Open(filepath.Join(cache, "IncidentLab", "incident-lab.db"))
	if err != nil {
		return err
	}
	defer userStore.Close()
	aiService := ai.New(userStore, service)
	defer aiService.Close()
	runnerService := runner.New(userStore, service)
	var browserArgs []string
	if port, err := strconv.ParseUint(os.Getenv("INCIDENT_LAB_VERIFY_PORT"), 10, 16); err == nil && port >= 1024 {
		browserArgs = []string{"--remote-debugging-address=127.0.0.1", "--remote-debugging-port=" + strconv.Itoa(int(port))}
	}
	bundle, err := assets.ReadFile("assets/workbench.tar.gz")
	if err != nil {
		return err
	}
	var app *application.App
	launch := workbench.New(
		filepath.Join(cache, "IncidentLab", "workbench"),
		bundle,
		func() {
			application.InvokeSync(func() {
				if window, exists := app.Window.GetByName("workbench"); exists {
					window.Show()
					window.Focus()
					return
				}
				app.Window.NewWithOptions(application.WebviewWindowOptions{
					Name: "workbench", Title: "Incident Lab Workbench", Width: 1440, Height: 900,
					MinWidth: 940, MinHeight: 600, URL: workbench.URL,
				})
			})
		},
		aiService.WorkbenchEnv,
		func() {
			_ = userStore.LogActivity("", "Full Workbench", "started_workbench", "Started local Docker workbench")
		},
	)
	app = application.New(application.Options{
		Name:        "Incident Lab",
		Description: "Local coding and debugging practice",
		Icon:        appIcon,
		Services: []application.Service{
			application.NewService(service),
			application.NewService(userStore),
			application.NewService(aiService),
			application.NewService(runnerService),
			application.NewService(launch),
			application.NewService(update.New(func() { app.Quit() })),
		},
		Assets: application.AssetOptions{
			Handler: application.BundledAssetFileServer(frontend),
			Middleware: func(next http.Handler) http.Handler {
				return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
					if r.Header.Get("x-wails-window-name") != "launcher" {
						http.NotFound(w, r)
						return
					}
					next.ServeHTTP(w, r)
				})
			},
		},
		Windows: application.WindowsOptions{
			AdditionalBrowserArgs: browserArgs,
			WebviewUserDataPath:   filepath.Join(cache, "IncidentLab", "WebView2"),
		},
	})
	app.Window.NewWithOptions(application.WebviewWindowOptions{
		Name:      "launcher",
		Title:     "Incident Lab",
		Width:     1200,
		Height:    820,
		MinWidth:  720,
		MinHeight: 560,
		URL:       "/",
	})
	return app.Run()
}
