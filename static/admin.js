let authClient = null;

const $ = selector => document.querySelector(selector);

async function api(url, options = {}) {
  return authClient.api(url, options);
}

function showDenied(message) {
  $("#admin").classList.add("hidden");
  $("#denied").classList.remove("hidden");
  $("#denied").querySelector("p").textContent = message;
}

function escapeHtml(value) {
  return String(value ?? "").replace(/[&<>"']/g, char => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;",
    '"': "&quot;", "'": "&#39;"
  })[char]);
}

async function load() {
  try {
    const [overview, users] = await Promise.all([
      api("/api/admin/overview"),
      api("/api/admin/users?q=" + encodeURIComponent($("#search").value))
    ]);

    $("#denied").classList.add("hidden");
    $("#admin").classList.remove("hidden");

    $("#usersCount").textContent = overview.users;
    $("#verifiedCount").textContent = overview.verified_users;
    $("#tradesCount").textContent = overview.trade_count;

    $("#pnlCount").textContent = new Intl.NumberFormat("en-IN", {
      style: "currency",
      currency: "INR"
    }).format(overview.network_net_pnl);

    $("#users").innerHTML = users.map(user => `
      <tr>
        <td>${escapeHtml(user.email)}</td>
        <td>${escapeHtml(user.quotex_trader_id)}</td>
        <td>${user.verified ? "Yes" : "No"}</td>
        <td>${escapeHtml(user.role)}</td>
        <td>${user.trade_count}</td>
        <td>${Number(user.net_pnl).toFixed(2)}</td>
        <td>${user.is_active ? "Active" : "Suspended"}</td>
        <td>
          <button class="secondary" data-id="${Number(user.id)}"
            data-active="${user.is_active}">
            ${user.is_active ? "Suspend" : "Reactivate"}
          </button>
        </td>
      </tr>
    `).join("");

    document.querySelectorAll("#users [data-id]").forEach(button => {
      button.onclick = async () => {
        try {
          await api("/api/admin/users/" + button.dataset.id + "/status", {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              is_active: button.dataset.active !== "true"
            })
          });
          await load();
        } catch (error) {
          alert(error.message);
        }
      };
    });
  } catch (error) {
    showDenied(error.message);
  }
}

async function initializeAdmin() {
  try {
    authClient = await window.TradingJournalAuth;

    const clerk = authClient.clerk;

    clerk.addListener(() => {
      if (clerk.user) {
        load();
      } else {
        showDenied("Please sign in using your Clerk account.");
      }
    });

    if (!clerk.user) {
      showDenied("Please sign in using your Clerk account.");
      return;
    }

    await load();
  } catch (error) {
    showDenied("Clerk initialization failed: " + error.message);
  }
}

$("#refresh").onclick = load;

$("#search").oninput = () => {
  clearTimeout(window.searchTimer);
  window.searchTimer = setTimeout(load, 300);
};

$("#logout").onclick = async () => {
  if (authClient) {
    await authClient.clerk.signOut();
  }
  window.location.href = "/";
};

$("#addIds").onclick = async () => {
  try {
    const ids = $("#ids").value.split(/\s+/).filter(Boolean);

    const result = await api("/api/admin/referred-traders", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ trader_ids: ids })
    });

    $("#idMsg").textContent =
      `Added ${result.added}; already present ${result.already_present}.`;

    $("#ids").value = "";
    await load();
  } catch (error) {
    $("#idMsg").textContent = error.message;
  }
};

initializeAdmin();
