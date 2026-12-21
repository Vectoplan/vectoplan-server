(() => {
  "use strict";
  const $ = id => document.getElementById(id);
  const canEdit = document.querySelector("main").dataset.edit === "1";
  const text = (id, value) => { $(id).textContent = value; };
  const time = (iso, detail) => new Date(iso).toLocaleString("de-DE", {
    timeZone:"Europe/Berlin", day:"2-digit", month:"2-digit", year:"numeric",
    ...(detail ? {hour:"2-digit",minute:"2-digit"} : {})
  });
  const category = key => Array.from($("filter").options).find(o => o.value === key)?.text || "Unsortiert";
  const panel = document.querySelector(".workspace");
  const controls = Array.from(document.querySelectorAll("nav button"));
  let info, direction = "", selected, offset = 0, generation = 0, draft, searchTimer, readId = 0;
  let noticeTimer;
  function notice(value = "", error = false) {
    clearTimeout(noticeTimer);
    const target = $("feedback");
    target.hidden = !value;
    target.textContent = value;
    target.classList.toggle("error", error);
    if (value && !error) noticeTimer = setTimeout(() => { target.hidden = true; }, 5500);
  }
  async function api(action, values = {}) {
    const response = await fetch(location.pathname, {method:"POST", headers:{"Content-Type":"application/json"},
      cache:"no-store", body:JSON.stringify({action,...values})});
    const result = await response.json().catch(() => null);
    if (!response.ok || !result) throw new Error(result?.message || "Postfach nicht erreichbar. Bitte erneut anmelden oder aktualisieren.");
    return result;
  }
  async function run(button, task, alert) {
    if (button.disabled) return;
    button.disabled = true;
    if (alert) alert.textContent = "";
    notice();
    try { await task(); }
    catch (e) {
      if (alert) alert.textContent = e.message;
      else notice(e.message, true);
    } finally { button.disabled = false; }
  }
  function show(view) {
    for (const id of ["reader","compose","empty"]) if ($(id)) $(id).hidden = view !== id;
    panel.classList.toggle("detail", view !== "empty");
    if ($("write")) $("write").disabled = view === "compose";
  }
  function boxStatus(data) {
    text("address", data.address);
    $("copyAddress").disabled = false;
    const pending = data.provider === "pending";
    $("queue").hidden = !data.pending;
    text("queueText", data.pending + (data.pending === 1 ? " Nachricht wartet" : " Nachrichten warten") + " auf die Filecloud-Ablage.");
    if ($("setup")) $("setup").hidden = !pending;
    text("emptyTitle", pending ? "Postfach einrichten" : "Projektpost");
    text("emptyText", pending ? ($("setup") ?
      "Wähle für deine Organisation den VECTOPLAN-Mailserver oder verbinde ein bestehendes Sammelpostfach." :
      "Die Organisationsverwaltung kann den Mailserver einrichten.") :
      data.local ? "Im lokalen Betrieb kannst du anderen eingerichteten Projektpostfächern schreiben." :
      "Hier findest du den gemeinsamen Schriftverkehr deines Projektteams.");
  }
  function add(tag, parent, value, style) {
    const element = document.createElement(tag);
    if (style) element.className = style;
    element.textContent = value;
    parent.append(element);
    return element;
  }
  function mark() {
    for (const item of $("items").querySelectorAll("button")) {
      item.setAttribute("aria-current",String(item.dataset.id === selected?.id));
    }
  }
  async function list(append = false) {
    const id = ++generation;
    const data = await api("list", {direction,category:$("filter").value,search:$("query").value,offset:append ? offset : 0});
    if (id !== generation) return;
    info = data;
    boxStatus(data);
    if (!append) {
      $("items").replaceChildren();
      offset = 0;
    }
    for (const item of data.items) {
      const row = add("button",$("items"),"","item");
      row.dataset.id = item.id;
      const line = add("div",row,"","row");
      add("span",line,(item.direction === "in" ? "Eingang" : "Ausgang") + " · " + category(item.category));
      add("time",line,time(item.created));
      add("strong",row,item.subject);
      add("small",row,item.direction === "in" ? item.sender : item.recipient);
      if (item.state === "partial") add("small",row,"Teilweise zugestellt");
      if (item.state === "failed" || item.state === "sending") add("small",row,"Versand nicht bestätigt");
      row.onclick = () => { if (discard()) run(row, () => read(item.id)); };
    }
    offset += data.items.length;
    $("more").hidden = !data.more;
    if (!offset) add("p",$("items"),direction || $("query").value || $("filter").value ?
      "Keine passenden Nachrichten." : "Noch keine Nachrichten.");
    mark();
  }
  async function read(id) {
    const seq = ++readId;
    const m = await api("read",{id});
    if (seq !== readId) return;
    selected = m;
    text("subject",m.subject);
    if (m.direction === "out" && m.html) {
      // Only our server's allowlisted, attribute-free editor markup.
      $("body").innerHTML = m.html;
    } else {
      text("body",m.body || "Der Inhalt ist in der Originaldatei enthalten.");
    }
    $("body").classList.toggle("formatted",!!m.html);
    text("from",m.sender); text("to",m.to); text("ccValue",m.cc);
    $("ccLabel").hidden = $("ccValue").hidden = !m.cc;
    $("importance").hidden = !m.important;
    text("direction",m.direction === "in" ? "Eingang" : "Ausgang");
    text("stamp",time(m.created,true));
    $("category").value = m.category;
    $("senderRule").hidden = $("ruleHint").hidden = m.direction !== "in";
    if (m.direction === "in") $("senderCategory").value = m.senderCategory;
    const partial = m.state === "partial";
    $("delivery").hidden = !partial;
    text("delivery",partial ? "Ein Teil der Empfänger wurde vom Mailserver abgelehnt. Bitte vor erneutem Versand prüfen." : "");
    text("fileStatus", m.state === "failed" || m.state === "sending" ? "Versand nicht bestätigt" :
      m.archived ? "In Filecloud abgelegt" : m.archiveError === "storage_assignment_required" ? "Projektablage in Filecloud zuordnen" : "Filecloud-Ablage offen");
    $("download").lastChild.textContent = m.attachments.length ? "Original mit Anhängen (.eml) · " + m.attachments.join(", ") : "Original (.eml)";
    $("download").href = location.pathname + "?download=" + encodeURIComponent(id);
    show("reader");
    $("reader").scrollTop = 0;
    mark();
  }
  function discard() {
    if (!draft) return true;
    if ($("send").disabled || !confirm("Den geöffneten Entwurf verwerfen?")) return false;
    draft = null;
    show("empty");
    return true;
  }
  async function refresh(sync = false) {
    if (canEdit && sync) await api("sync");
    await list();
    if (selected && !draft) await read(selected.id);
  }
  for (const button of controls) button.onclick = () => {
    if (!discard()) return;
    direction = button.dataset.dir;
    selected = null; readId++;
    show("empty");
    for (const b of controls) b.setAttribute("aria-pressed", String(b === button));
    run(button, () => list());
  };
  function filter() {
    if (!draft) { selected = null; readId++; show("empty"); }
    list().catch(e => notice(e.message,true));
  }
  $("query").oninput = () => { clearTimeout(searchTimer); searchTimer = setTimeout(filter,250); };
  $("filter").onchange = filter;
  $("more").onclick = () => run($("more"), () => list(true));
  document.querySelector(".back").onclick = () => { readId++; selected=null; show("empty"); mark(); };
  $("syncButton").onclick = () => run($("syncButton"), () => refresh(true));
  $("copyAddress").onclick = () => run($("copyAddress"),async () => {
    await navigator.clipboard.writeText(info.address);
    notice("Projektadresse kopiert.");
  });
  const resetFilters = () => {
    $("filter").value = $("query").value = direction = "";
    for (const b of controls) b.setAttribute("aria-pressed",String(!b.dataset.dir));
  };
  async function encoded(file, max) {
    if (!file || file.size > max * 1024 * 1024) throw new Error("Bitte eine Datei bis " + max + " MiB wählen.");
    return new Promise((resolve,reject) => {
      const reader = new FileReader();
      reader.onerror = () => reject(new Error("Datei nicht lesbar."));
      reader.onload = () => resolve(reader.result.split(",")[1]);
      reader.readAsDataURL(file);
    });
  }
  function handle(form, task) {
    form.onsubmit = event => {
      event.preventDefault();
      run(form.querySelector("button.primary"), () => task(form.elements),form.querySelector("[role=alert]"));
    };
  }
  for (const b of document.querySelectorAll("[data-close]")) b.onclick = () => b.closest("dialog").close();
  if (canEdit) {
    $("retry").onclick = () => run($("retry"),async () => { await api("archive"); await refresh(); });
    for (const action of ["category","senderCategory"]) {
      const field = $(action);
      field.onchange = () => run(field,async () => {
        const message = selected;
        try { await api(action,{id:message.id,category:field.value}); }
        catch(e) { if (selected === message) field.value = message[action]; throw e; }
        await refresh();
        if (action === "senderCategory") notice(field.value === "allgemein" ?
          "Zuordnung entfernt. Abgelegte Nachrichten bleiben unverändert." : "Absender im Projekt zugeordnet.");
      });
    }
    const form = $("compose"), editor = $("editor"), important = $("important");
    const f = form.elements;
    const changed = () => { draft = crypto.randomUUID(); };
    const commands = Array.from(form.querySelectorAll("[data-cmd]"));
    function formatting() {
      if (!draft || !editor.contains(document.getSelection().anchorNode)) return;
      for (const button of commands) {
        if (button.hasAttribute("aria-pressed")) {
          button.setAttribute("aria-pressed",String(document.queryCommandState(button.dataset.cmd)));
        }
      }
    }
    document.addEventListener("selectionchange",formatting);
    for (const button of commands) {
      button.onmousedown = e => e.preventDefault();
      button.onclick = () => {
        editor.focus();
        document.execCommand(button.dataset.cmd);
        formatting();
      };
    }
    editor.onpaste = event => {
      event.preventDefault();
      document.execCommand("insertText",false,event.clipboardData.getData("text/plain"));
    };
    editor.ondrop = event => event.preventDefault();
    important.onclick = () => {
      important.setAttribute("aria-pressed",String(important.getAttribute("aria-pressed") !== "true"));
      changed();
    };
    $("attach").onclick = () => f.file.click();
    f.file.onchange = () => {
      const file = f.file.files[0];
      if (file && (!file.size || file.size > 5 * 1024 * 1024)) {
        f.file.value = "";
        notice("Bitte eine nicht leere Datei bis 5 MiB auswählen.",true);
      }
      $("attached").hidden = !f.file.files.length;
      text("fileName",f.file.files[0]?.name || "");
      changed();
    };
    $("removeFile").onclick = () => { f.file.value = ""; f.file.onchange(); };
    function compose(mode = "new") {
      if (!info || !discard()) return;
      if (info.provider === "pending") {
        if ($("openSettings")) $("openSettings").click();
        else notice("Die Organisationsverwaltung muss zuerst einen Mailserver einrichten.");
        return;
      }
      notice();
      readId++;
      changed();
      form.reset();
      editor.replaceChildren();
      $("attached").hidden = true;
      important.setAttribute("aria-pressed","false");
      for (const button of commands) if (button.hasAttribute("aria-pressed")) button.setAttribute("aria-pressed","false");
      const reply = mode === "reply";
      text("composerTitle",reply ? "Antworten" : mode === "forward" ? "Weiterleiten" : "Neue E-Mail");
      if (reply) {
        f.to.value = selected.direction === "in" ? selected.sender : selected.to;
        f.subject.value = ("Re: " + selected.subject.replace(/^Re:\s*/i,"")).slice(0,250);
        f.category.value = selected.category;
      }
      if (mode === "forward") {
        f.subject.value = ("WG: " + selected.subject.replace(/^WG:\s*/i,"")).slice(0,250);
        editor.innerText = "\n\n—— Weitergeleitete Nachricht ——\nVon: " + selected.sender +
          "\nAn: " + selected.to + "\nBetreff: " + selected.subject + "\n\n" + selected.body;
        if (selected.attachments.length) notice("Nur der Nachrichtentext wird weitergeleitet. Anhänge bitte separat hinzufügen.");
      }
      show("compose");
      (reply ? editor : f.to).focus();
    }
    $("write").onclick = () => compose();
    $("reply").onclick = () => compose("reply");
    $("forward").onclick = () => compose("forward");
    $("cancel").onclick = () => {
      if (discard()) { notice(); show(selected ? "reader":"empty"); }
    };
    form.oninput = changed;
    handle(form,async () => {
      const file = f.file.files[0];
      const body = editor.innerText.trim();
      if (!body || body.length > 100000) {
        editor.focus();
        throw new Error("Bitte eine Nachricht mit bis zu 100.000 Zeichen eingeben.");
      }
      const values = {requestId:draft,category:f.category.value,to:f.to.value,cc:f.cc.value,
        subject:f.subject.value,body,html:editor.innerHTML,important:important.getAttribute("aria-pressed")==="true"};
      form.inert = true;
      try {
        if (file) Object.assign(values,{attachment:await encoded(file,5), filename:file.name});
        const result = await api("send",values);
        draft = null; show("empty"); resetFilters();
        await list(); await read(result.id);
        if (!result.partial) notice("E-Mail gesendet.");
      } finally { form.inert = false; }
    });
    $("openImport").onclick = () => { if(discard()) $("importBox").showModal(); };
    handle($("importForm"),async f => {
      const result = await api("import",{file:await encoded(f.file.files[0],7),category:f.category.value});
      $("importBox").close(); $("importForm").reset(); resetFilters();
      await list(); await read(result.id);
    });
  }
  if ($("settings")) {
    const form = $("settingsForm");
    function provider() {
      const external = form.elements.provider.value === "external";
      $("external").disabled = $("external").hidden = !external;
      $("hosted").hidden = external;
      text("saveSettings",external ? "Zugänge prüfen und speichern" : "Mailserver einrichten");
    }
    form.onchange = provider;
    $("settings").onclose = () => form.reset();
    $("openSettings").onclick = $("setup").onclick = () => {
      if (!info) return;
      form.elements.provider.value = info.provider === "external" ? "external":"hosted";
      if (info.provider === "external") form.elements.domain.value = info.domain;
      text("hostedAddress",info.hostedAddress);
      text("hostedInfo", info.hostedLocal ? "Lokaler Betrieb. Externe E-Mails erfordern eine freigeschaltete Domain, einen Maileingang und einen Versandserver." :
        "Die Plattform übernimmt Versand und Empfang über ihre konfigurierte Domain.");
      provider(); $("settings").showModal();
    };
    handle(form,async f => {
      if (info.provider !== "pending" && !confirm("Mailserver für alle Projekte der Organisation aktualisieren?")) return;
      const data = Object.fromEntries(new FormData(form));
      if (data.smtpPort) data.smtpPort = Number(data.smtpPort);
      await api("settings",data);
      $("settings").close(); await list(); notice("Mailserver für die Organisation eingerichtet.");
    });
  }
  // Only an open project can supply a fresh grant for incoming mail and Filecloud.
  let polling = false;
  setInterval(async () => {
    if (polling || document.hidden || !info || draft || offset > 50 ||
        document.querySelector("dialog[open]") || (canEdit && $("category").disabled)) return;
    polling = true;
    try {
      if (canEdit) await api("sync");
      if (!draft && !document.hidden) await list();
    } catch (e) {
      notice(e.message, true);
    } finally { polling = false; }
  }, 60000);
  list().then(async () => {
    if (!canEdit) return;
    if (info.pending) { await api("archive"); await list(); }
    if (info.provider === "external") await refresh(true);
  }).catch(e => notice(e.message,true));
})();