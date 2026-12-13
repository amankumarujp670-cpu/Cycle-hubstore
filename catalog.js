(() => {
  "use strict";

  const cfg = window.CYCLE_CONFIG;
  const box = document.getElementById("productsList");

  if (!box) return;

  if (
    !cfg ||
    !window.supabase ||
    !cfg.SUPABASE_URL ||
    !cfg.SUPABASE_PUBLISHABLE_KEY
  ) {
    box.innerHTML =
      '<p class="empty">Catalog configuration unavailable. Please refresh.</p>';
    console.error("CYCLE HUB: Supabase configuration missing.");
    return;
  }

  const db = window.supabase.createClient(
    cfg.SUPABASE_URL,
    cfg.SUPABASE_PUBLISHABLE_KEY
  );

  const esc = v =>
    String(v ?? "").replace(/[&<>"']/g, c => ({
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#39;"
    }[c]));

  const money = v =>
    "₹" + Number(v || 0).toLocaleString("en-IN");

  const whatsappNumber = String(cfg.WHATSAPP_NUMBER || "").replace(/\\D/g, "");
  const validWhatsApp = /^\\d{10,15}$/.test(whatsappNumber);

  async function load() {
    try {
      let q = db
        .from("products")
        .select("*")
        .eq("is_active", true)
        .order("created_at", { ascending: false });

      if (window.CYCLE_CATEGORY) {
        q = q.eq("category", window.CYCLE_CATEGORY);
      }

      const { data, error } = await q;

      if (error) {
        console.error(error);
        box.innerHTML =
          '<p class="empty">Unable to load products. Please refresh.</p>';
        return;
      }

      if (!data?.length) {
        box.innerHTML =
          '<p class="empty">No bicycles in this collection yet.</p>';
        return;
      }

      const colorMap = {
        black: "#111111",
        white: "#ffffff",
        red: "#e53935",
        blue: "#1565c0",
        green: "#2e7d32",
        yellow: "#fdd835",
        orange: "#f57c00",
        pink: "#ec407a",
        purple: "#7e57c2",
        grey: "#9e9e9e",
        maroon: "#800000",
        gold: "#d4af37"
      };

      box.innerHTML = data.map(p => {
        const msg = encodeURIComponent(
          "Hello CYCLE HUB, I am interested in " +
          p.name +
          ". Please share more details."
        );

        const colors = (p.colors || [])
          .map(c =>
            `<span class="product-color"
              title="${esc(c)}"
              style="background:${colorMap[String(c).toLowerCase()] || "#888"}"></span>`
          )
          .join("");

        let safeImageUrl = "";
        if (p.image_url) {
          try {
            const parsedImageUrl = new URL(p.image_url, window.location.href);
            if (["https:", "http:"].includes(parsedImageUrl.protocol)) safeImageUrl = parsedImageUrl.href;
          } catch (_) {}
        }
        const image = safeImageUrl
          ? `<img loading="lazy" decoding="async" src="${esc(safeImageUrl)}" alt="${esc(p.name)}">`
          : "<span aria-hidden=\"true\">🚲</span>";

        const mrp =
          p.mrp && Number(p.mrp) > Number(p.price)
            ? `<del>${money(p.mrp)}</del>`
            : "";

        return `
          <article class="product-card">
            <div class="product-image">
              ${image}
            </div>

            <div class="product-info">
              <h3>${esc(p.name)}</h3>

              <p class="muted">
                ${esc(p.brand || "")}
                ${esc(p.model || "")}
              </p>

              <p class="price">
                ${money(p.price)} ${mrp}
              </p>

              <p class="desc">
                ${esc(p.description || "")}
              </p>

              ${
                colors
                  ? `<div class="product-colors" aria-label="Available colours">${colors}</div>`
                  : ""
              }

              ${validWhatsApp
                ? `<a class="product-btn" target="_blank" rel="noopener noreferrer" href="https://wa.me/${whatsappNumber}?text=${msg}">ENQUIRE ON WHATSAPP</a>`
                : '<p class="muted">WhatsApp enquiries temporarily unavailable.</p>'}
            </div>
          </article>
        `;
      }).join("");

    } catch (error) {
      console.error("CYCLE HUB catalog error:", error);
      box.innerHTML =
        '<p class="empty">Unable to load products. Please refresh.</p>';
    }
  }

  load();

  if ("IntersectionObserver" in window) {
    const observer = new IntersectionObserver(entries => {
      entries.forEach(e => {
        if (e.isIntersecting) {
          e.target.classList.add("visible");
          observer.unobserve(e.target);
        }
      });
    }, { threshold: 0.08 });

    document
      .querySelectorAll(".wrap, .section-head, .category")
      .forEach(el => {
        el.classList.add("reveal");
        observer.observe(el);
      });
  } else {
    document
      .querySelectorAll(".wrap, .section-head, .category")
      .forEach(el => el.classList.add("visible"));
  }

})();
