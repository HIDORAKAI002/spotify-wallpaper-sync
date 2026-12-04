(function () {
  if (window.__swsAndroidBridgeInstalled) return;
  window.__swsAndroidBridgeInstalled = true;

  var sockets = [];

  function AndroidWebSocket(url) {
    this.url = url;
    this.readyState = 1; // OPEN
    this.onopen = null;
    this.onmessage = null;
    this.onclose = null;
    this.onerror = null;
    sockets.push(this);
    var self = this;
    setTimeout(function () {
      if (self.onopen) self.onopen({ type: "open" });
      if (window.AndroidBridge && window.AndroidBridge.onReady) {
        window.AndroidBridge.onReady();
      }
    }, 0);
  }

  AndroidWebSocket.OPEN = 1;
  AndroidWebSocket.CLOSED = 3;
  AndroidWebSocket.prototype.send = function (data) {
    if (window.AndroidBridge && window.AndroidBridge.onClientMessage) {
      window.AndroidBridge.onClientMessage(String(data));
    }
  };
  AndroidWebSocket.prototype.close = function () {
    this.readyState = 3;
    sockets = sockets.filter(function (socket) { return socket !== this; }, this);
    if (this.onclose) this.onclose({ type: "close" });
  };

  window.WebSocket = AndroidWebSocket;

  window.__androidPush = function (jsonStr) {
    sockets.slice().forEach(function (socket) {
      if (socket.readyState === AndroidWebSocket.OPEN && socket.onmessage) {
        socket.onmessage({ data: jsonStr });
      }
    });
  };

  var origFetch = window.fetch ? window.fetch.bind(window) : null;
  window.fetch = function (input, init) {
    var url = typeof input === "string" ? input : (input && input.url) || "";
    if (url.indexOf("/api/wallpaper/attach") !== -1 || url.indexOf("/api/wallpaper/detach") !== -1) {
      return Promise.resolve(
        new Response(JSON.stringify({ ok: true }), {
          status: 200,
          headers: { "Content-Type": "application/json" }
        })
      );
    }
    return origFetch ? origFetch(input, init) : Promise.reject(new Error("fetch unavailable"));
  };
})();
