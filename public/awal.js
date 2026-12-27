/* Paket 27 (K2): skrip awal dipindah dari index.html agar Content-Security-Policy bisa melarang skrip sebaris. */
      // Hanya halaman depan di domain utama yang boleh diindeks Google.
      (function () {
        var h = location.hostname, p = location.pathname;
        if (!/^(www\.)?lajnahquran\.web\.id$/.test(h) || (p !== '/' && p !== '')) {
          var m = document.createElement('meta');
          m.name = 'robots';
          m.content = 'noindex, nofollow';
          document.head.appendChild(m);
        }
      })();
    
      window.addEventListener('vite:preloadError', function () {
        try {
          if (sessionStorage.getItem('lq:preload-reload') === '1') return;
          sessionStorage.setItem('lq:preload-reload', '1');
        } catch (e) {}
        if ('caches' in window) {
          caches.keys().then(function (ks) {
            return Promise.all(ks.map(function (k) { return caches.delete(k); }));
          }).finally(function () { window.location.reload(); });
        } else {
          window.location.reload();
        }
      });
    
