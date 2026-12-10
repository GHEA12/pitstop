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
    await renderGauges();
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
    } catch (e) {
      setStateMachine(selected.project.activated ? 3 : 0);
      alert("Activation failed: " + ((e && (e.shortMessage || e.message)) || "unknown error"));
    }
  });

  loadProjects().then(() => openBay(CFG.contracts.demoProjectId)).catch((e) => {
    $("laneEmpty").hidden = false;
    $("laneEmpty").textContent = "Could not reach Atlantic RPC: " + (e.message || e);
  });
})();
