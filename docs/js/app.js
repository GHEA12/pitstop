// PitStop console logic: reads the registry, renders the pit lane and the
// pit bay, draws fuel gauges from the quota vault, and runs demo actions.
// Reads work without a wallet (public RPC). Writes need a connected wallet
// on Atlantic (688689). Sponsored sends route through PitStopSponsored,
// which stays inert until the official Quickstart lands.
(function () {
  const CFG = window.PITSTOP_CONFIG;
  const $ = (id) => document.getElementById(id);

  const readProvider = new ethers.JsonRpcProvider(CFG.rpcUrl);
  const registryRead = new ethers.Contract(CFG.contracts.registry, CFG.abis.registry, readProvider);

  let walletProvider = null;
  let signer = null;
  let account = null;
  let projects = [];
  let selected = null; // { project, vault, app }

  const short = (a) => a ? a.slice(0, 6) + "…" + a.slice(-4) : "–";
  const txLink = (h) => `${CFG.explorer}/tx/${h}`;

  async function loadProjects() {
    const count = Number(await registryRead.projectCount());
    const list = [];
    for (let i = 0; i < count; i++) {
      const p = await registryRead.getProject(i);
      list.push({
        id: i, owner: p.owner, name: p.name, dapp: p.dapp, sponsor: p.sponsor,
        quotaVault: p.quotaVault, quotaPerUser: Number(p.quotaPerUser),
        activated: p.activated, registeredAt: Number(p.registeredAt)
      });
    }
    projects = list;
    $("statProjects").textContent = String(count);
    renderLane();
  }

  function renderLane() {
    const q = $("searchBox").value.trim().toLowerCase();
    const f = $("filterState").value;
    const s = $("sortBy").value;
    let rows = projects.filter((p) =>
      (!q || p.name.toLowerCase().includes(q) || p.dapp.toLowerCase().includes(q)) &&
      (f === "all" || (f === "open") === p.activated)
    );
    rows.sort((a, b) =>
      s === "name" ? a.name.localeCompare(b.name) :
      s === "quota" ? b.quotaPerUser - a.quotaPerUser :
      s === "state" ? Number(b.activated) - Number(a.activated) :
      a.id - b.id
    );
    $("projectGrid").innerHTML = rows.map((p) => `
      <article class="car" data-id="${p.id}" tabindex="0">
        <div class="car-top">
          <span class="car-num">BAY ${String(p.id + 1).padStart(2, "0")}</span>
          <span class="pill ${p.activated ? "pill-open" : "pill-closed"}">${p.activated ? "Pump open" : "Not pulled in"}</span>
        </div>
        <h3>${p.name}</h3>
        <p>dApp ${short(p.dapp)} · sponsor ${short(p.sponsor)}<br>owner ${short(p.owner)}</p>
        <span class="quota-chip">Fuel gauge: ${p.quotaPerUser} actions per user</span>
      </article>`).join("");
    $("laneEmpty").hidden = rows.length > 0;
    document.querySelectorAll(".car").forEach((el) => {
      el.addEventListener("click", () => openBay(Number(el.dataset.id)));
      el.addEventListener("keydown", (e) => { if (e.key === "Enter") openBay(Number(el.dataset.id)); });
    });
  }

  async function openBay(id) {
    const p = projects.find((x) => x.id === id);
    if (!p) return;
    const vault = new ethers.Contract(p.quotaVault, CFG.abis.vault, readProvider);
    const app = new ethers.Contract(p.dapp, CFG.abis.demoApp, readProvider);
    selected = { project: p, vault, app };

    $("bayPanel").hidden = false;
    $("bayTitle").textContent = `Pit bay: ${p.name}`;
    const pill = $("bayState");
    pill.textContent = p.activated ? "Pump open" : "Not pulled in";
    pill.className = "pill " + (p.activated ? "pill-open" : "pill-closed");
    $("bayFacts").innerHTML = [
      ["dApp contract", p.dapp], ["Sponsor", p.sponsor], ["Quota vault", p.quotaVault],
      ["Owner", p.owner], ["Quota per user", String(p.quotaPerUser)]
    ].map(([k, v]) => `<dt>${k}</dt><dd>${v}</dd>`).join("");

    setStateMachine(p.activated ? 3 : 0);
    $("activateBtn").disabled = p.activated;
    $("activateBtn").textContent = p.activated ? "Pump already open" : "Open the pump (activate)";

    $("evidenceList").innerHTML = CFG.evidence.map((e) => `
      <li>${e.label} · <a href="${txLink(e.tx)}" target="_blank" rel="noopener">${short(e.tx)}</a></li>`).join("");

    try {
      const n = await app.entryCount();
      $("statActions").textContent = String(Number(n));
    } catch (_) { /* hero stat is best effort */ }

    await renderGauges();
    updateRefillVisibility();
    loadActivity();
    $("bayPanel").scrollIntoView({ behavior: "smooth" });
  }

  function setStateMachine(step) {
    document.querySelectorAll("#stateMachine li").forEach((li) => {
      const s = Number(li.dataset.state);
      li.className = s < step ? "done" : s === step ? (step === 3 ? "done" : "now") : "";
    });
  }

  async function renderGauges() {
    if (!selected) return;
    const { project: p, vault } = selected;
    const users = [];
    if (account) users.push({ label: "Your wallet", addr: account });
    // The recorded evidence run used the deployer; show it as the demo driver.
    users.push({ label: "Demo driver (evidence run)", addr: p.owner });
    const seen = new Set();
    let html = "";
    for (const u of users) {
      if (seen.has(u.addr)) continue;
      seen.add(u.addr);
      const used = Number(await vault.usedBy(u.addr));
      const quota = Number(await vault.quotaPerUser());
      const left = Math.max(0, quota - used);
      const pct = quota === 0 ? 0 : Math.round((left / quota) * 100);
      html += `
        <div class="gauge">
          <div class="gauge-head"><span class="who">${u.label}: ${short(u.addr)}</span>
          <span>${left} of ${quota} left</span></div>
          <div class="gauge-track"><div class="gauge-fill ${left === 0 ? "low" : ""}" style="width:${pct}%"></div></div>
          <div class="gauge-scale"><span>E · empty, pump refuses</span><span>F · full tank</span></div>
        </div>`;
    }
    $("gaugeWrap").innerHTML = html;
  }

  async function connect() {
    if (!window.ethereum) { alert("No wallet found. PitStop defaults to OKX Wallet."); return; }
    walletProvider = new ethers.BrowserProvider(window.ethereum);
    const net = await walletProvider.getNetwork();
    if (Number(net.chainId) !== CFG.chainId) {
      try {
        await window.ethereum.request({
          method: "wallet_switchEthereumChain", params: [{ chainId: CFG.chainIdHex }]
        });
      } catch (e) {
        alert("Please switch your wallet to Pharos Atlantic (688689).");
        return;
      }
      walletProvider = new ethers.BrowserProvider(window.ethereum);
    }
    signer = await walletProvider.getSigner();
    account = await signer.getAddress();
    $("connectBtn").textContent = short(account);
    $("regWalletPill").textContent = "Owner wallet: " + short(account);
    $("regWalletPill").className = "pill pill-open";
    if (!$("regSponsor").value) $("regSponsor").value = account;
    await renderGauges();
    updateRefillVisibility();
  }

  function feedTx({ label, hash, mode, refused }) {
    const li = document.createElement("li");
    const tag = refused
      ? `<span class="tag tag-refused">Refused: quota exceeded</span>`
      : mode === "sponsored"
        ? `<span class="tag tag-sponsored">Sponsored by PitStop</span><span class="tag tag-sponsored">0 Gas</span>`
        : `<span class="tag tag-standard">Standard tx · sponsored path pending Quickstart</span>`;
    li.innerHTML = `<span>${label}</span>
      <span class="tx-meta">${tag}
      ${hash ? `<a href="${txLink(hash)}" target="_blank" rel="noopener">${short(hash)}</a>` : ""}</span>`;
    $("txFeed").prepend(li);
    return li;
  }

  async function runAction(message, expectRefusal) {
    if (!signer || !selected) { alert("Connect a wallet and open a pit bay first."); return; }
    const { project: p } = selected;
    const appW = new ethers.Contract(p.dapp, CFG.abis.demoApp, signer);
    const li = feedTx({ label: `Sending: "${message}"`, mode: "pending" });
    li.querySelector(".tx-meta").innerHTML = `<span class="tag tag-pending">Sending…</span>`;
    try {
      if (window.PitStopSponsored.available) {
        await window.PitStopSponsored.sendSponsored(walletProvider, signer, p, message);
      }
      const tx = await appW.signGuestbook(message);
      li.querySelector("span").textContent = `Guestbook signed: "${message}"`;
      li.querySelector(".tx-meta").innerHTML =
        `<span class="tag tag-standard">Standard tx · sponsored path pending Quickstart</span>
         <a href="${txLink(tx.hash)}" target="_blank" rel="noopener">${short(tx.hash)}</a>`;
      await tx.wait();
    } catch (e) {
      const msg = (e && (e.shortMessage || e.message)) || "transaction failed";
      const isQuota = msg.includes("QuotaExceeded") || msg.includes("quota");
      li.querySelector("span").textContent = expectRefusal && isQuota
        ? "The pump refused: tank empty. That refusal is the on-chain evidence."
        : `Failed: ${msg}`;
      li.querySelector(".tx-meta").innerHTML = isQuota
        ? `<span class="tag tag-refused">Refused: quota exceeded</span>`
        : "";
    }
    await renderGauges();
    loadActivity();
  }

  $("connectBtn").addEventListener("click", connect);
  ["searchBox", "filterState", "sortBy"].forEach((id) =>
    $(id).addEventListener("input", renderLane));
  $("runForm").addEventListener("submit", (e) => {
    e.preventDefault();
    runAction($("runMessage").value.trim(), false);
  });
  $("refusalBtn").addEventListener("click", () => runAction("One lap too many", true));
  $("activateBtn").addEventListener("click", async () => {
    if (!signer || !selected) { alert("Connect the project owner's wallet first."); return; }
    const regW = new ethers.Contract(CFG.contracts.registry, CFG.abis.registry, signer);
    setStateMachine(1);
    try {
      const tx = await regW.markActivated(selected.project.id);
      setStateMachine(2);
      await tx.wait();
      selected.project.activated = true;
      setStateMachine(3);
      $("activateBtn").disabled = true;
      $("activateBtn").textContent = "Pump already open";
      renderLane();
      loadActivity();
    } catch (e) {
      setStateMachine(selected.project.activated ? 3 : 0);
      alert("Activation failed: " + ((e && (e.shortMessage || e.message)) || "unknown error"));
    }
  });

  /* ---------- Register your project ---------- */

  $("registerForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    const st = $("regStatus");
    const check = $("regVaultCheck");
    if (!signer || !account) {
      st.textContent = "Connect your wallet first. The registering wallet becomes the project owner.";
      return;
    }
    const name = $("regName").value.trim();
    const dapp = $("regDapp").value.trim();
    const sponsor = $("regSponsor").value.trim() || account;
    const vaultAddr = $("regVault").value.trim();
    const quota = Number($("regQuota").value);
    if (!name) { st.textContent = "Give the project a name."; return; }
    for (const [label, v] of [["dApp", dapp], ["Sponsor", sponsor], ["Quota vault", vaultAddr]]) {
      if (!ethers.isAddress(v)) { st.textContent = `${label} address is not a valid address.`; return; }
    }
    if (!Number.isInteger(quota) || quota < 1) { st.textContent = "Quota per user must be a whole number of 1 or more."; return; }

    // Read the vault back before sending: the registry does not check that
    // the address really is a PitStopQuotaVault, so the console does.
    const probe = new ethers.Contract(vaultAddr, CFG.abis.vault, readProvider);
    let vaultQuota, gate;
    try {
      vaultQuota = Number(await probe.quotaPerUser());
      gate = await probe.gate();
    } catch (_) {
      st.textContent = "That vault address does not answer like a PitStopQuotaVault (quotaPerUser and gate are unreadable). Deploy one first, then register.";
      return;
    }
    if (gate.toLowerCase() !== dapp.toLowerCase()) {
      check.textContent = `Vault check: this vault's gate is ${gate}, not your dApp. Only the gate can draw quota, so set the vault's gate to your dApp (vault.setGate) before registering, or the project's actions will all revert.`;
      st.textContent = "Not sent: the vault gate does not point at your dApp yet.";
      return;
    }
    if (vaultQuota !== quota) {
      check.textContent = `Vault check: this vault enforces a cap of ${vaultQuota} per user, but the form says ${quota}. The vault's number is the one enforced on-chain, so the registry record must match it.`;
      st.textContent = "Not sent: quota in the form does not match the vault's own cap.";
      return;
    }
    check.textContent = `Vault check passed: cap of ${vaultQuota} per user, gate is your dApp. The console's demo vault belongs to the demo project in the lane and is never reused for new projects.`;

    const regW = new ethers.Contract(CFG.contracts.registry, CFG.abis.registry, signer);
    $("regSubmit").disabled = true;
    st.textContent = "Sending registration…";
    try {
      const tx = await regW.registerProject(name, dapp, sponsor, vaultAddr, quota);
      st.innerHTML = `Registration sent · <a href="${txLink(tx.hash)}" target="_blank" rel="noopener">${short(tx.hash)}</a>`;
      const receipt = await tx.wait();
      let newId = null;
      for (const log of receipt.logs) {
        try {
          const parsed = registryRead.interface.parseLog(log);
          if (parsed && parsed.name === "ProjectRegistered") newId = Number(parsed.args.projectId);
        } catch (_) { /* not a registry log */ }
      }
      await loadProjects();
      if (newId !== null) {
        st.innerHTML = `Registered as project #${newId} and opened below · <a href="${txLink(tx.hash)}" target="_blank" rel="noopener">${short(tx.hash)}</a>`;
        openBay(newId);
      } else {
        st.textContent = "Registered. The lane above has been refreshed.";
      }
    } catch (err) {
      st.textContent = "Registration failed: " + ((err && (err.shortMessage || err.message)) || "unknown error");
    } finally {
      $("regSubmit").disabled = false;
    }
  });

  /* ---------- Refill a tank (owner only) ---------- */

  async function updateRefillVisibility() {
    const card = $("refillCard");
    if (!selected || !account) { card.hidden = true; return; }
    const isOwner = account.toLowerCase() === selected.project.owner.toLowerCase();
    card.hidden = !isOwner;
    if (!isOwner) return;
    try {
      const vOwner = await selected.vault.owner();
      if (vOwner.toLowerCase() !== account.toLowerCase()) {
        $("refillNote").textContent = `Shown because your wallet owns this project in the registry. Heads up: the vault itself is owned by ${short(vOwner)}, and the vault checks its own owner, so a refill sent from your wallet will revert. The vault owner has to send it.`;
      }
    } catch (_) { /* note stays generic if the read fails */ }
  }

  $("refillForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    const st = $("refillStatus");
    if (!signer || !selected) { st.textContent = "Connect the project owner's wallet first."; return; }
    const user = $("refillUser").value.trim();
    if (!ethers.isAddress(user)) { st.textContent = "That is not a valid user address."; return; }
    const vaultW = new ethers.Contract(selected.project.quotaVault, CFG.abis.vault, signer);
    $("refillBtn").disabled = true;
    st.textContent = "Sending refill…";
    try {
      const tx = await vaultW.resetUser(user);
      await tx.wait();
      st.innerHTML = `Tank refilled for ${short(user)}: usage reset to zero · <a href="${txLink(tx.hash)}" target="_blank" rel="noopener">${short(tx.hash)}</a>`;
      await renderGauges();
      loadActivity();
    } catch (err) {
      st.textContent = "Refill failed: " + ((err && (err.shortMessage || err.message)) || "unknown error");
    } finally {
      $("refillBtn").disabled = false;
    }
  });

  /* ---------- Activity log (on-chain events, no backend) ---------- */

  async function queryAll(contract, filter) {
    // The Atlantic RPC rejects eth_getLogs ranges over 1,000 blocks, so the
    // scan from the deployment block runs in 900-block windows.
    const latest = await readProvider.getBlockNumber();
    const from = CFG.activityFromBlock;
    const CHUNK = 900;
    const out = [];
    for (let start = from; start <= latest; start += CHUNK) {
      const end = Math.min(start + CHUNK - 1, latest);
      out.push(...(await contract.queryFilter(filter, start, end)));
    }
    return out;
  }

  async function loadActivity() {
    if (!selected) return;
    const list = $("activityList");
    const p = selected.project;
    list.innerHTML = `<li><span>Reading events from Atlantic…</span></li>`;
    try {
      const vaultC = new ethers.Contract(p.quotaVault, CFG.abis.vault, readProvider);
      const appC = new ethers.Contract(p.dapp, CFG.abis.demoApp, readProvider);
      // Each event source is queried in isolation. One unavailable filter
      // (for example a stale cached config.js whose ABI predates an event)
      // or one failed query must never blank the whole log: the remaining
      // sources still render, and the gap is noted at the end of the list.
      const failedSources = [];
      const safe = async (name, contract, makeFilter) => {
        try {
          const filter = makeFilter();
          if (!filter) throw new Error(name + " filter unavailable");
          return await queryAll(contract, filter);
        } catch (_) {
          failedSources.push(name);
          return [];
        }
      };
      const [registered, activated, regQuota, regSponsor, signed, consumed, resets, vaultQuotaEv, gateEv] =
        await Promise.all([
          safe("ProjectRegistered", registryRead, () => registryRead.filters.ProjectRegistered?.(p.id, null)),
          safe("ProjectActivated", registryRead, () => registryRead.filters.ProjectActivated?.(p.id, null)),
          safe("QuotaUpdated (registry)", registryRead, () => registryRead.filters.QuotaUpdated?.(p.id)),
          safe("SponsorUpdated", registryRead, () => registryRead.filters.SponsorUpdated?.(p.id)),
          safe("GuestbookSigned", appC, () => appC.filters.GuestbookSigned?.()),
          safe("QuotaConsumed", vaultC, () => vaultC.filters.QuotaConsumed?.()),
          safe("QuotaReset", vaultC, () => vaultC.filters.QuotaReset?.()),
          safe("QuotaUpdated (vault)", vaultC, () => vaultC.filters.QuotaUpdated?.()),
          safe("GateUpdated", vaultC, () => vaultC.filters.GateUpdated?.())
        ]);

      // Merge a guestbook action with the quota it consumed in the same tx.
      const consumedByTx = new Map(consumed.map((ev) => [ev.transactionHash, ev]));
      const rows = [];
      const push = (ev, tag, tagClass, text) => rows.push({
        block: ev.blockNumber, index: ev.index ?? ev.logIndex ?? 0,
        tx: ev.transactionHash, tag, tagClass, text
      });
      for (const ev of registered) push(ev, "Registered", "tag-standard",
        `Project registered by ${short(ev.args.owner)} · quota ${Number(ev.args.quotaPerUser)} per user`);
      for (const ev of activated) push(ev, "Pump open", "tag-sponsored",
        `Activation recorded by ${short(ev.args.owner)}`);
      for (const ev of regQuota) push(ev, "Quota set", "tag-standard",
        `Registry quota set to ${Number(ev.args.quotaPerUser)} per user`);
      for (const ev of regSponsor) push(ev, "Sponsor set", "tag-standard",
        `Sponsor updated to ${short(ev.args.sponsor)}`);
      const signedTx = new Set();
      for (const ev of signed) {
        signedTx.add(ev.transactionHash);
        const c = consumedByTx.get(ev.transactionHash);
        const quotaNote = c ? ` · quota ${Number(c.args.used)} of ${Number(c.args.quota)} used` : "";
        push(ev, "Action", "tag-standard",
          `Guestbook signed by ${short(ev.args.user)}: "${ev.args.message}"${quotaNote}`);
      }
      for (const ev of consumed) {
        if (signedTx.has(ev.transactionHash)) continue;
        push(ev, "Quota used", "tag-pending",
          `${short(ev.args.user)} used quota ${Number(ev.args.used)} of ${Number(ev.args.quota)}`);
      }
      for (const ev of resets) push(ev, "Refill", "tag-pending",
        `Tank refilled for ${short(ev.args.user)}: usage reset to zero`);
      for (const ev of vaultQuotaEv) push(ev, "Vault quota set", "tag-standard",
        `Vault cap set to ${Number(ev.args.quotaPerUser)} per user`);
      for (const ev of gateEv) push(ev, "Gate set", "tag-standard",
        `Vault gate set to ${short(ev.args.gate)}`);

      rows.sort((a, b) => b.block - a.block || b.index - a.index);

      const blocks = [...new Set(rows.map((r) => r.block))];
      const times = new Map();
      await Promise.all(blocks.map(async (b) => {
        try {
          const blk = await readProvider.getBlock(b);
          if (blk) times.set(b, new Date(Number(blk.timestamp) * 1000));
        } catch (_) { /* time is best effort */ }
      }));

      const shown = rows.slice(0, 40);
      list.innerHTML = shown.length ? shown.map((r) => {
        const t = times.get(r.block);
        const when = t ? t.toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" }) : `block ${r.block}`;
        return `<li><span>${r.text}</span>
          <span class="tx-meta"><span class="tag ${r.tagClass}">${r.tag}</span><span>${when}</span>
          <a href="${txLink(r.tx)}" target="_blank" rel="noopener">${short(r.tx)}</a></span></li>`;
      }).join("") : `<li><span>No events found for this project yet.</span></li>`;
      if (rows.length > shown.length) {
        list.innerHTML += `<li><span>Showing the latest ${shown.length} of ${rows.length} events.</span></li>`;
      }
      if (failedSources.length) {
        list.innerHTML += `<li><span>Some event sources could not be read (${failedSources.join(", ")}); everything else is shown above.</span></li>`;
      }
    } catch (err) {
      list.innerHTML = `<li><span>Could not read events: ${(err && err.message) || err}</span></li>`;
    }
  }

  $("activityRefresh").addEventListener("click", loadActivity);

  // Hero proof band: the recorded boundary run, rendered from the same
  // config evidence the pit bay uses, plus the live chain head so a judge
  // can see the network is alive right now. Both are best effort.
  function renderProofChain() {
    const el = $("proofChain");
    if (!el) return;
    el.innerHTML = CFG.evidence.map((e, i) => `
      <li><span class="proof-num">${String(i + 1).padStart(2, "0")}</span>
      <span class="proof-label">${e.label}</span>
      <a href="${txLink(e.tx)}" target="_blank" rel="noopener">${short(e.tx)}</a></li>`).join("");
  }

  async function loadLiveBlock() {
    const el = $("liveBlock");
    if (!el) return;
    try {
      const n = await readProvider.getBlockNumber();
      el.textContent = "#" + Number(n).toLocaleString("en-US");
    } catch (_) { el.textContent = "unavailable"; }
  }

  renderProofChain();
  loadLiveBlock();

  loadProjects().then(() => openBay(CFG.contracts.demoProjectId)).catch((e) => {
    $("laneEmpty").hidden = false;
    $("laneEmpty").textContent = "Could not reach Atlantic RPC: " + (e.message || e);
  });
})();
