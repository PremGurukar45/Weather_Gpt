/* Hide Settings from public visitors. It stays visible on localhost for testing. */
if (!["localhost", "127.0.0.1"].includes(location.hostname)) {
    const style = document.createElement("style");
    style.textContent = '[data-view="settings"], [data-view-jump="settings"], #view-settings, #sidebarApiUrl { display: none !important; }';
    document.head.appendChild(style);
}
