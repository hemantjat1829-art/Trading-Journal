/* Loads Clerk's browser SDK with the publishable key supplied by the API. */
(function () {
  function loadScript(src, attributes) {
    return new Promise((resolve, reject) => {
      const script = document.createElement("script");
      script.src = src;
      script.defer = true;
      script.crossOrigin = "anonymous";
      Object.entries(attributes || {}).forEach(([key, value]) => script.setAttribute(key, value));
      script.onload = resolve;
      script.onerror = () => reject(new Error("Unable to load Clerk authentication."));
      document.head.append(script);
    });
  }

  function clerkDomain(publishableKey) {
    const encoded = publishableKey.split("_")[2];
    if (!encoded) throw new Error("Invalid Clerk publishable key.");
    return atob(encoded).replace(/\$$/, "");
  }

  window.TradingJournalAuth = (async () => {
    const response = await fetch("/api/config");
    if (!response.ok) throw new Error("Authentication is not configured.");
    const config = await response.json();
    const domain = clerkDomain(config.clerk_publishable_key);
    await loadScript(`https://${domain}/npm/@clerk/ui@1/dist/ui.browser.js`);
    await loadScript(`https://${domain}/npm/@clerk/clerk-js@6/dist/clerk.browser.js`, {
      "data-clerk-publishable-key": config.clerk_publishable_key,
    });
    await window.Clerk.load({ ui: { ClerkUI: window.__internal_ClerkUICtor } });

    async function api(path, options = {}) {
      const token = await window.Clerk.session?.getToken();
      const headers = new Headers(options.headers || {});
      if (token) headers.set("Authorization", `Bearer ${token}`);
      const result = await fetch(path, { ...options, headers });
      let body = null;
      try { body = await result.json(); } catch (_) {}
      if (!result.ok) {
        const detail = body && typeof body.detail === "string" ? body.detail : "Request failed";
        throw Object.assign(new Error(detail), { status: result.status });
      }
      return body;
    }

    return {
      clerk: window.Clerk,
      config,
      api,
      mountSignIn(node) {
        node.replaceChildren();
        window.Clerk.mountSignIn(node, { afterSignInUrl: "/", afterSignUpUrl: "/signup?complete=1" });
      },
      mountSignUp(node) {
        node.replaceChildren();
        window.Clerk.mountSignUp(node, { afterSignUpUrl: "/signup?complete=1", afterSignInUrl: "/" });
      },
      mountUserButton(node) {
        node.replaceChildren();
        window.Clerk.mountUserButton(node);
      },
    };
  })();
})();

