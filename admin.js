(() => {
  "use strict";

  const cfg = window.CYCLE_CONFIG;

  if (!cfg || !window.supabase) {
    alert("Supabase configuration not found. Check config.js and Supabase CDN.");
    return;
  }

  const db = window.supabase.createClient(
    cfg.SUPABASE_URL,
    cfg.SUPABASE_PUBLISHABLE_KEY
  );

  const $ = id => document.getElementById(id);
  let session = null;
  let membershipsCache = [];

  const say = message => {
    const el = $("message");
    if (el) el.textContent = message;
  };

  const esc = value => String(value ?? "").replace(/[&<>"']/g, char => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;"
  }[char]));

  const money = value =>
    "₹" + Number(value || 0).toLocaleString("en-IN");

  const cleanPhone = value =>
    String(value || "").replace(/\D/g, "");

  const dateOnly = value => {
    const date = new Date(value);
    return new Date(date.getTime() - date.getTimezoneOffset() * 60000)
      .toISOString().slice(0, 10);
  };

  const addMonthsMinusDay = (date, months) => {
    const result = new Date(date + "T12:00:00");
    result.setMonth(result.getMonth() + months);
    result.setDate(result.getDate() - 1);
    return dateOnly(result);
  };

  const prettyDate = value => value
    ? new Date(value + "T12:00:00").toLocaleDateString("en-IN", {
        day: "2-digit",
        month: "short",
        year: "numeric"
      })
    : "—";

  async function login() {
    const email = $("adminEmail").value.trim().toLowerCase();
    const password = $("adminPassword").value;

    if (email !== String(cfg.ADMIN_EMAIL).toLowerCase()) {
      return say("This email is not authorised.");
    }

    if (!password) return say("Enter your password.");

    say("Logging in...");

    const { data, error } = await db.auth.signInWithPassword({
      email,
      password
    });

    if (error) return say("Login failed: " + error.message);

    if (data.user.email.toLowerCase() !== String(cfg.ADMIN_EMAIL).toLowerCase()) {
      await db.auth.signOut();
      return say("Admin access denied.");
    }

    session = data.session;
    showAdmin();
  }

  function showAdmin() {
    $("loginBox").classList.add("hidden");
    $("adminBox").classList.remove("hidden");
    say("Welcome to CYCLE HUB Admin.");
    loadProducts().catch(error => say("Product loading error: " + error.message));
    loadMemberships().catch(error => say("Membership loading error: " + error.message));
  }

  async function logout() {
    await db.auth.signOut();
    session = null;
    $("adminBox").classList.add("hidden");
    $("loginBox").classList.remove("hidden");
    $("adminPassword").value = "";
    say("Logged out.");
  }

  function selectedColors() {
    return [...document.querySelectorAll("#colorPalette input:checked")]
      .map(input => input.value);
  }

  function setColors(values) {
    const selected = new Set(values || []);

    document.querySelectorAll("#colorPalette input").forEach(input => {
      input.checked = selected.has(input.value);
    });

    $("pColors").value = [...selected].join(", ");
  }

  function resetForm() {
    [
      "editId", "pName", "pBrand", "pModel",
      "pPrice", "pMrp", "pColors", "pDescription"
    ].forEach(id => {
      if ($(id)) $(id).value = "";
    });

    setColors([]);
    $("pCategory").value = "";
    $("pStock").value = "1";
    $("pImage").value = "";
    $("imagePreview").classList.remove("show");
    $("pActive").checked = true;
    $("formTitle").textContent = "Add New Product";
    $("saveBtn").textContent = "SAVE PRODUCT";
  }

  async function save() {
    if (!session) return say("Please login first.");

    const name = $("pName").value.trim();
    const category = $("pCategory").value;
    const price = $("pPrice").value;

    const numericPrice = Number(price);
    const mrpValue = $("pMrp").value === "" ? null : Number($("pMrp").value);
    const stockValue = Number($("pStock").value || 0);
    if (!name || !category || price === "" || !Number.isFinite(numericPrice) || numericPrice < 0 ||
      (mrpValue !== null && (!Number.isFinite(mrpValue) || mrpValue < numericPrice)) ||
      !Number.isInteger(stockValue) || stockValue < 0) {
      return say("Check product name, category, price, MRP and whole-number stock quantity.");
    }

    const button = $("saveBtn");
    button.disabled = true;
    button.textContent = "SAVING...";

    try {
      const editId = $("editId").value;
      const file = $("pImage").files[0];
      let imageUrl = null;

      if (editId) {
        const { data, error } = await db.from("products")
          .select("image_url")
          .eq("id", editId)
          .single();

        if (error) throw error;
        imageUrl = data.image_url;
      }

      if (file) {
        if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) throw new Error("Choose a JPG, PNG or WebP image.");
        if (file.size > 5 * 1024 * 1024) throw new Error("Image must be 5 MB or smaller.");

        const extension = (file.name.split(".").pop() || "jpg")
          .toLowerCase()
          .replace(/[^a-z0-9]/g, "") || "jpg";

        const path = Date.now() + "-" +
          Math.random().toString(36).slice(2) + "." + extension;

        const { error } = await db.storage.from(cfg.STORAGE_BUCKET)
          .upload(path, file, {
            upsert: false,
            contentType: file.type
          });

        if (error) throw error;

        imageUrl = db.storage.from(cfg.STORAGE_BUCKET)
          .getPublicUrl(path).data.publicUrl;
      }

      const product = {
        name,
        brand: $("pBrand").value.trim(),
        category,
        model: $("pModel").value.trim(),
        description: $("pDescription").value.trim(),
        price: numericPrice,
        mrp: mrpValue,
        stock: stockValue,
        colors: selectedColors(),
        is_active: $("pActive").checked,
        image_url: imageUrl,
        updated_at: new Date().toISOString()
      };

      const result = editId
        ? await db.from("products").update(product).eq("id", editId)
        : await db.from("products").insert(product);

      if (result.error) throw result.error;

      say(editId ? "Product updated successfully." : "Product added successfully.");
      resetForm();
      await loadProducts();

    } catch (error) {
      say("Error: " + error.message);
    } finally {
      button.disabled = false;
      button.textContent = $("editId").value
        ? "UPDATE PRODUCT"
        : "SAVE PRODUCT";
    }
  }

  async function loadProducts() {
    if (!session) return;

    const box = $("adminProducts");
    box.innerHTML = '<p class="empty">Loading...</p>';

    const { data, error } = await db.from("products")
      .select("*")
      .order("created_at", { ascending: false });

    if (error) {
      box.innerHTML =
        '<p class="empty">Could not load: ' + esc(error.message) + "</p>";
      return;
    }

    if (!data?.length) {
      box.innerHTML = '<p class="empty">No products added yet.</p>';
      return;
    }

    box.innerHTML = data.map(product => `
      <div class="admin-item">
        <strong>${esc(product.name)}</strong>
        <p>
          ${money(product.price)} · Stock: ${Number(product.stock)} ·
          ${product.is_active ? "Visible" : "Hidden"}
        </p>
        <button type="button" class="mini"
          data-edit="${esc(product.id)}">EDIT</button>
        <button type="button" class="mini red"
          data-delete="${esc(product.id)}">DELETE</button>
      </div>
    `).join("");

    box.querySelectorAll("[data-edit]").forEach(button => {
      button.addEventListener("click", () =>
        editProduct(button.dataset.edit)
      );
    });

    box.querySelectorAll("[data-delete]").forEach(button => {
      button.addEventListener("click", () =>
        deleteProduct(button.dataset.delete)
      );
    });
  }

  async function editProduct(id) {
    const { data, error } = await db.from("products")
      .select("*")
      .eq("id", id)
      .single();

    if (error) return say("Could not open product: " + error.message);

    $("editId").value = data.id;
    $("pName").value = data.name || "";
    $("pBrand").value = data.brand || "";
    $("pCategory").value = data.category || "";
    $("pModel").value = data.model || "";
    $("pPrice").value = data.price ?? "";
    $("pMrp").value = data.mrp ?? "";
    $("pStock").value = data.stock ?? 0;
    setColors(data.colors || []);
    $("pDescription").value = data.description || "";
    $("pActive").checked = !!data.is_active;
    $("formTitle").textContent = "Edit Product";
    $("saveBtn").textContent = "UPDATE PRODUCT";

    window.scrollTo({ top: 0, behavior: "smooth" });
    say("Edit details and press UPDATE PRODUCT.");
  }

  async function deleteProduct(id) {
    if (!confirm("Delete this product?")) return;

    const { error } = await db.from("products")
      .delete()
      .eq("id", id);

    if (error) return say("Delete failed: " + error.message);

    say("Product deleted.");
    loadProducts();
  }

  const membershipTerms = [
    "Membership is valid only for the bicycle whose frame number is printed on this card.",
    "Validity is 12 months from the purchase date shown on this card.",
    "Only 2 basic check-ups are free. Every additional basic check-up costs ₹99 per visit.",
    "Accidental damage, falls, collisions, misuse or damage caused by negligence are not covered.",
    "Broken or damaged frame, fork, rim, tyre, tube, chain, brake, gear or other parts are chargeable.",
    "Rust, paint damage, scratches, dents and normal wear and tear are not covered.",
    "Damage caused by flooding, fire, immersion in water or other external events is not covered.",
    "Spare parts, accessories, replacements and major repairs are charged separately.",
    "Free check-up covers basic inspection and adjustment only; replacement parts are not included.",
    "Membership is non-transferable and cannot be used for another bicycle.",
    "Customer must present this card or the related cash memo for service.",
    "Any paid work will be started only after the customer is informed of the estimated charge and gives approval."
  ];

  async function createMembership() {
    if (!session) return say("Please login first.");

    const memo = $("mMemo").value.trim();
    const line = Number($("mLine").value);
    const frame = $("mFrame").value.trim();
    const name = $("mName").value.trim();
    const phone = cleanPhone($("mPhone").value);
    const brand = $("mBrand").value.trim();
    const model = $("mModel").value.trim();
    const purchase = $("mPurchaseDate").value;

    const normalizedPhone = phone.length === 12 && phone.startsWith("91") ? phone.slice(2) : phone;
    if (!memo || !Number.isInteger(line) || line < 1 || !frame || !name || !/^[6-9]\\d{9}$/.test(normalizedPhone) || !purchase) {
      return say("Enter all required fields and a valid 10-digit Indian mobile number.");
    }
    if (purchase > dateOnly(new Date())) return say("Purchase date cannot be in the future.");

    const payload = {
      cash_memo_number: memo,
      bicycle_line_no: line,
      frame_number: frame,
      customer_name: name,
      whatsapp_number: normalizedPhone,
      bicycle_brand: brand || null,
      bicycle_model: model || null,
      purchase_date: purchase,
      starts_on: purchase,
      expires_on: addMonthsMinusDay(purchase, 12),
      membership_plan: "FREE_BASIC_CARE",
      included_checkups: 2,
      used_checkups: 0,
      membership_status: "ACTIVE",
      whatsapp_delivery_status: "PENDING",
      notes: $("mNotes").value.trim() || null,
      created_by: session.user.id
    };

    const button = $("createMembershipBtn");
    button.disabled = true;
    button.textContent = "CREATING...";

    try {
      const { data, error } = await db.from("cycle_hub_memberships")
        .insert(payload)
        .select("*")
        .single();

      if (error) throw error;

      say("Membership created successfully.");

      [
        "mMemo", "mLine", "mFrame", "mName",
        "mPhone", "mBrand", "mModel", "mNotes"
      ].forEach(id => {
        $(id).value = "";
      });

      $("mPurchaseDate").value = dateOnly(new Date());

      await loadMemberships();
      showMembershipCard(data);

    } catch (error) {
      say("Membership error: " + error.message);
    } finally {
      button.disabled = false;
      button.textContent = "CREATE MEMBERSHIP & PRINT CARD";
    }
  }

  function membershipCardHtml(member) {
    const used = Number(member.used_checkups || 0);
    const included = Number(member.included_checkups || 2);
    const remaining = Math.max(0, included - used);

    return `
      <article class="cycle-print-card">
        <header class="cycle-print-head">
          <div class="cycle-print-brand">CYCLE HUB</div>
          <div class="cycle-print-tag">RIDE BETTER. LIVE BETTER.</div>
          <span class="cycle-print-ribbon">FREE BASIC CARE · 12 MONTHS</span>
        </header>

        <section class="cycle-print-body">
          <h2>MEMBERSHIP CARD</h2>

          <div class="cycle-print-grid">
            <div class="cycle-print-field"><small>Membership ID</small><b>${esc(member.membership_id || "—")}</b></div>
            <div class="cycle-print-field"><small>Frame Number</small><b>${esc(member.frame_number || "—")}</b></div>
            <div class="cycle-print-field"><small>Customer Name</small><b>${esc(member.customer_name || "—")}</b></div>
            <div class="cycle-print-field"><small>WhatsApp</small><b>${esc(member.whatsapp_number || "—")}</b></div>
            <div class="cycle-print-field"><small>Cash Memo / Line</small><b>${esc(member.cash_memo_number || "—")} / ${esc(member.bicycle_line_no || "—")}</b></div>
            <div class="cycle-print-field"><small>Bicycle</small><b>${esc([member.bicycle_brand, member.bicycle_model].filter(Boolean).join(" ") || "—")}</b></div>
            <div class="cycle-print-field"><small>Purchase Date</small><b>${prettyDate(member.purchase_date)}</b></div>
            <div class="cycle-print-field"><small>Valid Until</small><b>${prettyDate(member.expires_on)}</b></div>
          </div>

          <div class="cycle-print-benefits">
            <h3>YOUR SERVICE BENEFITS</h3>
            <p>✓ First 2 Basic Check-ups: <b>FREE</b></p>
            <p>✓ Check-ups remaining: <b>${remaining} of ${included}</b></p>
            <p>✓ Additional Basic Check-up: <strong>₹99 per visit</strong></p>
            <p>✓ Spare parts & major repairs: <b>Charged separately</b></p>
            <p class="cycle-print-note">Basic check-up includes brake inspection, tyre pressure, chain lubrication and nut & bolt check.</p>
          </div>
        </section>

        <section class="cycle-print-terms">
          <h3>TERMS & CONDITIONS</h3>
          <ol>${membershipTerms.map(term => `<li>${esc(term)}</li>`).join("")}</ol>
        </section>

        <footer class="cycle-print-footer">
          CYCLE HUB · CUSTOMER CARE · ${esc(cfg.WHATSAPP_NUMBER || "")}
        </footer>
      </article>
    `;
  }

  function installPrintStyles() {
    if ($("cycleHubPrintStyles")) return;

    const style = document.createElement("style");
    style.id = "cycleHubPrintStyles";
    style.textContent = `
      #cycleHubPrintView{position:fixed;inset:0;z-index:999999;overflow:auto;background:#eef2f7;padding:12px;font-family:Arial,sans-serif;color:#10233d}
      #cycleHubPrintView *{box-sizing:border-box}
      #cycleHubPrintView .cycle-print-card{width:100%;max-width:760px;margin:0 auto;background:#fff;border:2px solid #0b5ed7;border-radius:16px;overflow:hidden}
      #cycleHubPrintView .cycle-print-head{background:#06152e;color:#fff;padding:22px 25px;border-bottom:5px solid #d4af37}
      #cycleHubPrintView .cycle-print-brand{font-size:25px;font-weight:900;letter-spacing:2px}
      #cycleHubPrintView .cycle-print-tag{color:#8bdcff;font-size:11px;margin-top:5px;letter-spacing:1px}
      #cycleHubPrintView .cycle-print-ribbon{display:inline-block;margin-top:14px;background:#0b5ed7;color:#fff;padding:7px 12px;border-radius:20px;font-size:11px;font-weight:bold}
      #cycleHubPrintView .cycle-print-body{padding:22px 25px}
      #cycleHubPrintView .cycle-print-body h2{margin:0 0 15px;font-size:20px}
      #cycleHubPrintView .cycle-print-grid{display:grid;grid-template-columns:1fr 1fr;gap:12px}
      #cycleHubPrintView .cycle-print-field{border-bottom:1px solid #dce5ef;padding:8px 0;min-width:0}
      #cycleHubPrintView .cycle-print-field small{display:block;color:#64748b;font-size:9px;text-transform:uppercase;letter-spacing:1px}
      #cycleHubPrintView .cycle-print-field b{display:block;font-size:13px;margin-top:4px;overflow-wrap:anywhere}
      #cycleHubPrintView .cycle-print-benefits{margin-top:18px;padding:15px;border-radius:12px;background:#eef7ff}
      #cycleHubPrintView .cycle-print-benefits h3{margin:0 0 9px;color:#0b5ed7;font-size:14px}
      #cycleHubPrintView .cycle-print-benefits p{margin:5px 0;font-size:12px}
      #cycleHubPrintView .cycle-print-benefits strong{color:#0b5ed7}
      #cycleHubPrintView .cycle-print-note{font-size:10px!important;color:#52647a}
      #cycleHubPrintView .cycle-print-terms{padding:16px 25px 22px;border-top:1px solid #dce5ef}
      #cycleHubPrintView .cycle-print-terms h3{margin:0 0 9px;font-size:14px}
      #cycleHubPrintView .cycle-print-terms ol{margin:8px 0 0;padding-left:18px}
      #cycleHubPrintView .cycle-print-terms li{font-size:9px;line-height:1.5;margin:4px 0;color:#34465d}
      #cycleHubPrintView .cycle-print-footer{background:#06152e;color:#fff;text-align:center;padding:12px;font-size:10px;letter-spacing:1px}
      #cycleHubPrintView .cycle-print-actions{max-width:760px;margin:14px auto;display:flex;gap:10px;justify-content:center;flex-wrap:wrap}
      #cycleHubPrintView .cycle-print-actions button{padding:13px 20px;border:0;border-radius:8px;background:#0b5ed7;color:#fff;font-weight:bold;font-size:14px;cursor:pointer}
      #cycleHubPrintView .cycle-print-actions .close-btn{background:#475569}
      @media(max-width:520px){#cycleHubPrintView .cycle-print-body{padding:15px}#cycleHubPrintView .cycle-print-terms{padding:14px}#cycleHubPrintView .cycle-print-grid{gap:8px}#cycleHubPrintView .cycle-print-field b{font-size:12px}}
      @media print{
        html,body{width:100%!important;height:auto!important;margin:0!important;padding:0!important;background:#fff!important}
        body.cycle-hub-printing>*:not(#cycleHubPrintView){display:none!important}
        body.cycle-hub-printing #cycleHubPrintView{display:block!important;position:static!important;inset:auto!important;width:100%!important;height:auto!important;max-height:none!important;overflow:visible!important;padding:0!important;margin:0!important;background:#fff!important;color:#10233d!important}
        body.cycle-hub-printing #cycleHubPrintView .cycle-print-actions{display:none!important}
        body.cycle-hub-printing #cycleHubPrintView .cycle-print-card{width:100%!important;max-width:none!important;margin:0!important;border-radius:0!important;box-shadow:none!important;break-inside:avoid}
        body.cycle-hub-printing #cycleHubPrintView .cycle-print-head,body.cycle-hub-printing #cycleHubPrintView .cycle-print-footer,body.cycle-hub-printing #cycleHubPrintView .cycle-print-benefits{-webkit-print-color-adjust:exact!important;print-color-adjust:exact!important}
        @page{size:A4;margin:12mm}
      }
    `;
    document.head.appendChild(style);
  }

  function showMembershipCard(member) {
    if (!member) return say("Membership not found.");

    installPrintStyles();
    const oldView = $("cycleHubPrintView");
    if (oldView) oldView.remove();

    const view = document.createElement("div");
    view.id = "cycleHubPrintView";
    view.innerHTML = `
      ${membershipCardHtml(member)}
      <div class="cycle-print-actions">
        <button type="button" id="cycleHubOpenPrint">PRINT CARD</button>
        <button type="button" class="close-btn" id="cycleHubClosePrint">CLOSE PREVIEW</button>
      </div>
    `;
    document.body.appendChild(view);

    $("cycleHubOpenPrint").addEventListener("click", function () {
      say("Sending membership card to print...");
      document.body.classList.add("cycle-hub-printing");
      try {
        window.print();
      } catch (error) {
        document.body.classList.remove("cycle-hub-printing");
        say("Print error: " + error.message);
        alert("Print error: " + error.message);
      }
    });

    $("cycleHubClosePrint").addEventListener("click", function () {
      document.body.classList.remove("cycle-hub-printing");
      view.remove();
      say("Membership card closed.");
    });

    say("Membership card ready. Tap PRINT CARD.");
    view.scrollTop = 0;
  }

  window.addEventListener("afterprint", function () {
    document.body.classList.remove("cycle-hub-printing");
    say("Print window closed. You can print the card again if needed.");
  });

  function printMembershipCard(member) {
    if (!member) {
      say("Membership not found.");
      return;
    }
    showMembershipCard(member);
  }

  async function loadMemberships() {
    if (!session) return;

    const box = $("membersList");
    box.innerHTML = '<p class="empty">Loading memberships...</p>';

    const { data, error } = await db.from("cycle_hub_memberships")
      .select("*")
      .order("created_at", { ascending: false })
      .limit(100);

    if (error) {
      box.innerHTML =
        '<p class="empty">Could not load memberships: ' +
        esc(error.message) + "</p>";
      return;
    }

    membershipsCache = data || [];
    renderMemberships();
  }

  function renderMemberships() {
    const query = ($("memberSearch").value || "").trim().toLowerCase();

    const rows = membershipsCache.filter(member =>
      [
        member.membership_id,
        member.customer_name,
        member.whatsapp_number,
        member.frame_number,
        member.cash_memo_number
      ].some(value =>
        String(value || "").toLowerCase().includes(query)
      )
    );

    $("membersList").innerHTML = rows.map(member => `
      <div class="member-card-row">
        <strong>${esc(member.customer_name)} · ${esc(member.membership_id || "")}</strong>
        <p>
          Frame: ${esc(member.frame_number || "Not recorded")} ·
          Memo: ${esc(member.cash_memo_number)} /
          Line ${esc(member.bicycle_line_no)}<br>
          Valid until: ${prettyDate(member.expires_on)} ·
          Used: ${Number(member.used_checkups || 0)}/
          ${Number(member.included_checkups || 2)} ·
          ${esc(member.membership_status || "")}
        </p>
        <div class="member-actions">
          <button type="button" class="mini" data-card="${esc(member.id)}">PRINT CARD</button>
          <button type="button" class="mini" data-history="${esc(member.id)}">SERVICE HISTORY</button>
          <button type="button" class="mini" data-visit="${esc(member.id)}">RECORD CHECK-UP</button>
          <button type="button" class="mini" data-wa="${esc(member.id)}">WHATSAPP</button>
        </div>
      </div>
    `).join("") || '<p class="empty">No matching memberships found.</p>';

    $("membersList").querySelectorAll("[data-card]").forEach(button => {
      button.addEventListener("click", () => {
        const member = membershipsCache.find(item => item.id === button.dataset.card);
        if (!member) {
          say("Membership record not found.");
          return;
        }
        printMembershipCard(member);
      });
    });

    $("membersList").querySelectorAll("[data-history]").forEach(button => {
      button.addEventListener("click", () =>
        showServiceHistory(button.dataset.history)
      );
    });

    $("membersList").querySelectorAll("[data-visit]").forEach(button => {
      button.addEventListener("click", () =>
        showVisitForm(button.dataset.visit)
      );
    });

    $("membersList").querySelectorAll("[data-wa]").forEach(button => {
      button.addEventListener("click", () =>
        shareMembership(button.dataset.wa)
      );
    });
  }

  async function showServiceHistory(id) {
    const member = membershipsCache.find(item => item.id === id);
    if (!member) return;

    const { data, error } = await db.from("cycle_hub_service_visits")
      .select("*")
      .eq("membership_id", id)
      .order("service_date", { ascending: false });

    if (error) {
      $("serviceHistory").innerHTML =
        '<p class="message">History error: ' + esc(error.message) + "</p>";
      return;
    }

    const historyRows = (data || []).map(visit => `
      <p class="muted">
        ${prettyDate(visit.service_date)} · ${esc(visit.service_type)}<br>
        ${esc(visit.service_notes || "")}
      </p>
    `).join("");

    $("serviceHistory").innerHTML =
      '<div class="service-form"><h3>Service History · ' +
      esc(member.customer_name) + "</h3>" +
      (historyRows || '<p class="muted">No service visits recorded.</p>') +
      "</div>";

    $("serviceHistory").scrollIntoView({ behavior: "smooth", block: "nearest" });
  }

  function showVisitForm(id) {
    const member = membershipsCache.find(item => item.id === id);
    if (!member) return;

    const remaining = Math.max(
      0,
      Number(member.included_checkups || 2) -
      Number(member.used_checkups || 0)
    );

    $("serviceHistory").innerHTML = `
      <div class="service-form">
        <h3>Record Basic Check-up</h3>
        <p class="muted">
          ${esc(member.customer_name)} · ${esc(member.membership_id)} ·
          ${remaining > 0 ? remaining + " free check-up(s) remaining" : "₹99 charge applies"}
        </p>
        <label for="vDate">Service Date</label>
        <input id="vDate" type="date" value="${dateOnly(new Date())}">
        <label>Service Notes</label>
        <textarea id="vNotes" rows="2" placeholder="Work performed / condition"></textarea>
        <div class="service-checks">
          <label><input id="vBrake" type="checkbox" checked> Brake inspection</label>
          <label><input id="vTyre" type="checkbox" checked> Tyre pressure</label>
          <label><input id="vChain" type="checkbox" checked> Chain lubrication</label>
          <label><input id="vNut" type="checkbox" checked> Nut & bolt check</label>
        </div>
        <button class="btn" id="saveVisitBtn" type="button">SAVE SERVICE VISIT</button>
      </div>
    `;

    $("saveVisitBtn").onclick = () => saveVisit(member);
    $("serviceHistory").scrollIntoView({ behavior: "smooth", block: "nearest" });
  }

  async function saveVisit(member) {
    const button = $("saveVisitBtn");
    button.disabled = true;
    try {
      const serviceDate = $("vDate").value;
      if (!serviceDate) throw new Error("Choose the service date.");
      if (serviceDate > dateOnly(new Date())) throw new Error("Service date cannot be in the future.");
      const { data, error } = await db.rpc("record_cycle_hub_service_visit", {
        p_membership_id: member.id,
        p_service_date: serviceDate,
        p_service_notes: $("vNotes").value.trim(),
        p_brake_inspection: $("vBrake").checked,
        p_tyre_pressure_check: $("vTyre").checked,
        p_chain_lubrication: $("vChain").checked,
        p_nut_bolt_check: $("vNut").checked
      });
      if (error) throw error;
      const result = Array.isArray(data) ? data[0] : data;
      say(result?.is_free
        ? "Free check-up recorded. Remaining free check-ups: " + result.remaining_checkups
        : "Paid ₹99 check-up recorded. Please collect the charge from customer.");
      await loadMemberships();
      await showServiceHistory(member.id);
    } catch (error) {
      say("Service visit error: " + error.message);
    } finally {
      button.disabled = false;
    }
  }

  function shareMembership(id) {
    const member = membershipsCache.find(item => item.id === id);
    if (!member) return say("Membership not found.");

    let phone = cleanPhone(member.whatsapp_number);
    if (phone.length === 10) phone = "91" + phone;

    if (!/^\d{12}$/.test(phone)) {
      return say("Invalid WhatsApp number. Check the customer's number.");
    }

    const message = `CYCLE HUB - FREE BASIC CARE

Membership ID: ${member.membership_id || "—"}
Frame Number: ${member.frame_number || "—"}
Customer: ${member.customer_name || "—"}
Validity: ${prettyDate(member.starts_on)} to ${prettyDate(member.expires_on)}

SERVICE CHARGES:
First 2 Basic Check-ups: FREE
Additional Basic Check-up: ₹99 per visit
Spare parts and major repairs: Charged separately.

Please keep your membership card safely and follow its terms and conditions.

CYCLE HUB
Ride Better. Live Better.`;

    const url = "https://wa.me/" + phone + "?text=" + encodeURIComponent(message);
    const link = document.createElement("a");
    link.href = url;
    link.target = "_blank";
    link.rel = "noopener noreferrer";
    link.style.display = "none";
    document.body.appendChild(link);
    link.click();
    link.remove();
  }

  document.querySelectorAll("#colorPalette input").forEach(input => {
    input.addEventListener("change", () => {
      $("pColors").value = selectedColors().join(", ");
    });
  });

  $("pImage").addEventListener("change", () => {
    const file = $("pImage").files[0];
    const preview = $("imagePreview");

    if (!file) {
      preview.classList.remove("show");
      return;
    }

    if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) {
      say("Please choose a JPG, PNG or WebP image.");
      $("pImage").value = "";
      preview.classList.remove("show");
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      say("Image must be 5 MB or smaller.");
      $("pImage").value = "";
      preview.classList.remove("show");
      return;
    }
    if (preview.dataset.objectUrl) URL.revokeObjectURL(preview.dataset.objectUrl);
    preview.dataset.objectUrl = URL.createObjectURL(file);
    preview.src = preview.dataset.objectUrl;
    preview.classList.add("show");
  });

  $("loginBtn").addEventListener("click", () => {
    login().catch(error => say("Login error: " + error.message));
  });

  $("adminPassword").addEventListener("keydown", event => {
    if (event.key === "Enter") {
      login().catch(error => say("Login error: " + error.message));
    }
  });

  $("logoutBtn").addEventListener("click", logout);
  $("saveBtn").addEventListener("click", save);
  $("clearBtn").addEventListener("click", resetForm);

  $("createMembershipBtn").addEventListener("click", () => {
    createMembership().catch(error =>
      say("Membership error: " + error.message)
    );
  });

  $("memberSearch").addEventListener("input", renderMemberships);
  $("mPurchaseDate").value = dateOnly(new Date());

  db.auth.getSession().then(({ data }) => {
    if (
      data.session &&
      data.session.user.email?.toLowerCase() ===
      String(cfg.ADMIN_EMAIL).toLowerCase()
    ) {
      session = data.session;
      showAdmin();
    }
  }).catch(error => say("Session error: " + error.message));

})();
