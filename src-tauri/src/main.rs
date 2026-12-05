#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

fn main() {
    #[cfg(target_os = "linux")]
    {
        // Prevent WebKitGTK DMA-BUF / compositing freezes on Wayland (`niri`), NVIDIA, and VMware.
        if std::env::var_os("WEBKIT_DISABLE_DMABUF_RENDERER").is_none() {
            std::env::set_var("WEBKIT_DISABLE_DMABUF_RENDERER", "1");
        }
        if std::env::var_os("WEBKIT_DISABLE_COMPOSITING_MODE").is_none() {
            std::env::set_var("WEBKIT_DISABLE_COMPOSITING_MODE", "1");
        }

        // Preserve any AppImage-bundled GStreamer paths set by AppRun while appending existing
        // system GStreamer plugin directories so WebKitGTK can always locate appsink/autoaudiosink.
        let mut gst_paths: Vec<String> = std::env::var("GST_PLUGIN_SYSTEM_PATH_1_0")
            .unwrap_or_default()
            .split(':')
            .filter(|s| !s.is_empty())
            .map(str::to_string)
            .collect();
        for sys_dir in [
            "/usr/lib/gstreamer-1.0",
            "/usr/lib64/gstreamer-1.0",
            "/usr/lib/x86_64-linux-gnu/gstreamer-1.0",
        ] {
            if std::path::Path::new(sys_dir).is_dir() && !gst_paths.iter().any(|p| p == sys_dir) {
                gst_paths.push(sys_dir.to_string());
            }
        }
        if !gst_paths.is_empty() {
            std::env::set_var("GST_PLUGIN_SYSTEM_PATH_1_0", gst_paths.join(":"));
        }
    }
    ikoch_lib::run();
}
