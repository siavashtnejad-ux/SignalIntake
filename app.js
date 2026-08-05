const EUTILS = "https://eutils.ncbi.nlm.nih.gov/entrez/eutils/";
const TOOL_NAME = "ethical_horizon_scanner";

const DOMAIN_QUERIES = {
  ai: '("artificial intelligence"[Title/Abstract] OR "machine learning"[Title/Abstract] OR "large language model"[Title/Abstract] OR "clinical decision support"[Title/Abstract])',
  genomics: '(genomics[Title/Abstract] OR "genome editing"[Title/Abstract] OR CRISPR[Title/Abstract] OR "whole genome sequencing"[Title/Abstract])',
  neurotech: '(neurotechnology[Title/Abstract] OR "brain-computer interface"[Title/Abstract] OR "neural interface"[Title/Abstract] OR neurostimulation[Title/Abstract])',
  precision: '("precision medicine"[Title/Abstract] OR "personalized medicine"[Title/Abstract] OR pharmacogenomics[Title/Abstract])',
  reproductive: '("reproductive technolog*"[Title/Abstract] OR "assisted reproduction"[Title/Abstract] OR IVF[Title/Abstract] OR "embryo model"[Title/Abstract] OR "synthetic embryo"[Title/Abstract])',
  organoids: '(organoid*[Title/Abstract] OR "brain organoid"[Title/Abstract] OR "cerebral organoid"[Title/Abstract])',
  digital: '("digital health"[Title/Abstract] OR telemedicine[Title/Abstract] OR "digital therapeutics"[Title/Abstract] OR "health app"[Title/Abstract] OR wearable*[Title/Abstract])',
  custom: ''
};

const ETHICAL_THEMES = {
  "Consent": ["consent", "informed consent", "assent"],
  "Privacy": ["privacy", "confidentiality", "data protection", "surveillance"],
  "Autonomy": ["autonomy", "agency", "self-determination"],
  "Fairness & bias": ["bias", "fairness", "discrimination", "equity", "inequality"],
  "Governance": ["governance", "regulation", "regulatory", "oversight", "policy"],
  "Accountability": ["accountability", "liability", "responsibility"],
  "Safety": ["safety", "risk", "harm", "adverse"],
  "Human enhancement": ["enhancement", "augmentation", "human enhancement"],
  "Reproductive ethics": ["embryo", "germline", "reproductive autonomy", "parenthood"],
  "Research ethics": ["research ethics", "ethics review", "institutional review board", "irb"],
  "Transparency": ["transparency", "explainability", "interpretability", "black box"],
  "Access": ["access", "affordability", "digital divide", "resource allocation"]
};

const EMERGING_MARKERS = [
  "novel", "emerging", "first-in-human", "first in human", "proof-of-concept",
  "proof of concept", "pilot", "early-stage", "early stage", "prototype",
  "new approach", "new method", "rapidly evolving", "transformative", "disruptive"
];

const IRAN_MARKERS = [" iran ", "iranian", "tehran", "isfahan", "mashhad", "shiraz", "tabriz"];

const $ = (id) => document.getElementById(id);
const form = $("searchForm");
const domain = $("domain");
const customQuery = $("customQuery");
const fromYear = $("fromYear");
const toYear = $("toYear");
const retmax = $("retmax");
const sort = $("sort");
const email = $("email");
const queryPreview = $("queryPreview");
const resultsList = $("resultsList");
const message = $("message");
const signalFilter = $("signalFilter");
const exportBtn = $("exportBtn");

let currentPapers = [];

toYear.value = new Date().getFullYear();
email.value = localStorage.getItem("eh_ncbi_email") || "";

function buildQuery() {
  const base = DOMAIN_QUERIES[domain.value] || "";
  const extra = customQuery.value.trim();
  const parts = [];

  if (base) parts.push(base);
  if (extra) parts.push(`(${extra})`);

  const from = Number(fromYear.value);
  const to = Number(toYear.value);
  if (from && to) parts.push(`("${from}/01/01"[Date - Publication] : "${to}/12/31"[Date - Publication])`);

  return parts.join(" AND ") || "biomedicine";
}

function updatePreview() {
  queryPreview.textContent = buildQuery();
}
["change", "input"].forEach(evt => {
  domain.addEventListener(evt, updatePreview);
  customQuery.addEventListener(evt, updatePreview);
  fromYear.addEventListener(evt, updatePreview);
  toYear.addEventListener(evt, updatePreview);
});
updatePreview();

function ncbiParams(extra = {}) {
  const p = new URLSearchParams({ tool: TOOL_NAME, ...extra });
  const mail = email.value.trim();
  if (mail) p.set("email", mail);
  return p;
}

function setLoading(isLoading) {
  $("searchBtn").disabled = isLoading;
  $("searchBtn").querySelector("span:last-child").textContent = isLoading ? "Scanning…" : "Scan PubMed";
}

function showMessage(type, title, detail) {
  resultsList.innerHTML = "";
  message.hidden = false;
  message.className = `message ${type || ""}`;
  message.innerHTML = `<div class="empty-icon">${type === "error" ? "!" : type === "loading" ? "…" : "⌁"}</div>
    <h3>${escapeHtml(title)}</h3><p>${escapeHtml(detail)}</p>`;
}

function hideMessage() {
  message.hidden = true;
}

function escapeHtml(s = "") {
  return String(s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#039;'}[c]));
}

function text(el, selector) {
  return el.querySelector(selector)?.textContent?.trim() || "";
}

function allText(el, selector) {
  return [...el.querySelectorAll(selector)].map(n => n.textContent.trim()).filter(Boolean);
}

function parsePubDate(article) {
  const pubDate = article.querySelector("JournalIssue PubDate");
  if (!pubDate) return { year: "", display: "Date unavailable" };
  const year = text(pubDate, "Year") || (text(pubDate, "MedlineDate").match(/\d{4}/) || [""])[0];
  const month = text(pubDate, "Month");
  const day = text(pubDate, "Day");
  return { year, display: [day, month, year].filter(Boolean).join(" ") || text(pubDate, "MedlineDate") || "Date unavailable" };
}

function parseArticles(xmlText) {
  const xml = new DOMParser().parseFromString(xmlText, "application/xml");
  if (xml.querySelector("parsererror")) throw new Error("PubMed returned XML that could not be parsed.");

  return [...xml.querySelectorAll("PubmedArticle")].map(node => {
    const medline = node.querySelector("MedlineCitation");
    const article = medline?.querySelector("Article");
    const pmid = text(medline, "PMID");
    const title = article?.querySelector("ArticleTitle")?.textContent?.trim() || "Untitled record";
    const abstractParts = [...(article?.querySelectorAll("Abstract AbstractText") || [])].map(a => {
      const label = a.getAttribute("Label");
      return `${label ? label + ": " : ""}${a.textContent.trim()}`;
    });
    const abstract = abstractParts.join(" ") || "No abstract available in this PubMed record.";
    const authors = [...(article?.querySelectorAll("Author") || [])].map(a => {
      const collective = text(a, "CollectiveName");
      if (collective) return collective;
      return [text(a, "ForeName"), text(a, "LastName")].filter(Boolean).join(" ");
    }).filter(Boolean);
    const journal = text(article, "Journal Title") || text(article, "Journal ISOAbbreviation");
    const pub = parsePubDate(article);
    const doi = [...node.querySelectorAll("PubmedData ArticleId")].find(x => x.getAttribute("IdType") === "doi")?.textContent?.trim() || "";

    return { pmid, title, abstract, authors, journal, year: pub.year, date: pub.display, doi };
  });
}

function occurrences(haystack, needle) {
  if (!needle) return 0;
  let count = 0, pos = 0;
  while ((pos = haystack.indexOf(needle, pos)) !== -1) { count++; pos += needle.length; }
  return count;
}

function scorePaper(paper) {
  const body = ` ${paper.title} ${paper.abstract} `.toLowerCase();
  const themes = [];
  let ethicalHits = 0;

  for (const [theme, terms] of Object.entries(ETHICAL_THEMES)) {
    let themeHits = 0;
    for (const term of terms) themeHits += occurrences(body, term.toLowerCase());
    if (themeHits > 0) {
      themes.push(theme);
      ethicalHits += Math.min(themeHits, 3);
    }
  }

  const emergingHits = EMERGING_MARKERS.reduce((n, term) => n + (body.includes(term) ? 1 : 0), 0);
  const iranRelevant = IRAN_MARKERS.some(term => body.includes(term));

  // Exploratory, transparent heuristic — intentionally simple and inspectable.
  const ethicalScore = Math.min(100, ethicalHits * 9 + themes.length * 5);
  const emergenceScore = Math.min(100, emergingHits * 22 + (Number(paper.year) >= new Date().getFullYear() - 2 ? 15 : 5));
  const signalScore = Math.min(100, Math.round(ethicalScore * 0.68 + emergenceScore * 0.32 + (iranRelevant ? 8 : 0)));

  const ethicalIntensity = ethicalScore >= 55 ? "High" : ethicalScore >= 25 ? "Medium" : "Low";
  let maturity = "Established";
  if (emergingHits >= 2) maturity = "Early / emerging";
  else if (emergingHits === 1 || Number(paper.year) >= new Date().getFullYear() - 1) maturity = "Developing";

  return { ...paper, themes, ethicalScore, emergenceScore, signalScore, ethicalIntensity, maturity, iranRelevant };
}

async function scanPubMed() {
  const query = buildQuery();
  const max = Number(retmax.value);
  const sortMode = sort.value;

  const searchURL = `${EUTILS}esearch.fcgi?${ncbiParams({
    db: "pubmed", term: query, retmode: "json", retmax: String(max), sort: sortMode
  })}`;

  const searchRes = await fetch(searchURL);
  if (!searchRes.ok) throw new Error(`PubMed search failed (${searchRes.status}).`);
  const searchJSON = await searchRes.json();

  const ids = searchJSON?.esearchresult?.idlist || [];
  const count = Number(searchJSON?.esearchresult?.count || 0);

  if (!ids.length) return { count, papers: [] };

  const fetchURL = `${EUTILS}efetch.fcgi?${ncbiParams({
    db: "pubmed", id: ids.join(","), retmode: "xml"
  })}`;
  const fetchRes = await fetch(fetchURL);
  if (!fetchRes.ok) throw new Error(`PubMed record retrieval failed (${fetchRes.status}).`);
  const xml = await fetchRes.text();
  const papers = parseArticles(xml).map(scorePaper);

  return { count, papers };
}

function renderStats(total, papers) {
  $("totalMatches").textContent = total.toLocaleString();
  $("analyzedCount").textContent = papers.length.toLocaleString();
  $("signalCount").textContent = papers.filter(p => p.signalScore >= 35).length.toLocaleString();
  $("iranCount").textContent = papers.filter(p => p.iranRelevant).length.toLocaleString();
}

function renderPapers() {
  const filter = signalFilter.value;
  let papers = [...currentPapers];

  if (filter === "high") papers = papers.filter(p => p.ethicalIntensity === "High");
  if (filter === "medium") papers = papers.filter(p => p.ethicalIntensity === "Medium");
  if (filter === "iran") papers = papers.filter(p => p.iranRelevant);

  papers.sort((a,b) => b.signalScore - a.signalScore);

  resultsList.innerHTML = "";
  if (!papers.length) {
    showMessage("", "No papers in this filter", "Try another evidence filter or broaden the PubMed search.");
    return;
  }

  hideMessage();
  const tpl = $("paperTemplate");

  for (const paper of papers) {
    const node = tpl.content.cloneNode(true);
    const card = node.querySelector(".paper-card");
    const badges = node.querySelector(".badges");
    const intensityClass = paper.ethicalIntensity.toLowerCase();

    badges.innerHTML = `<span class="badge ${intensityClass}">${escapeHtml(paper.ethicalIntensity)} ethical intensity</span>` +
      (paper.signalScore >= 35 ? `<span class="badge medium">Candidate signal</span>` : "") +
      (paper.iranRelevant ? `<span class="badge iran">Iran relevant</span>` : "");

    node.querySelector(".paper-date").textContent = paper.date;
    node.querySelector(".paper-title").textContent = paper.title;

    const authors = paper.authors.slice(0, 4).join(", ") + (paper.authors.length > 4 ? " et al." : "");
    node.querySelector(".paper-meta").textContent =
      [authors, paper.journal, `PMID ${paper.pmid}`].filter(Boolean).join(" · ");

    node.querySelector(".paper-abstract").textContent = paper.abstract;
    node.querySelector(".maturity-value").textContent = paper.maturity;
    node.querySelector(".iran-value").textContent = paper.iranRelevant ? "Detected" : "Not detected";
    node.querySelector(".ethics-value").textContent = `${paper.ethicalIntensity} (${paper.ethicalScore})`;
    node.querySelector(".score-value").textContent = `${paper.signalScore}/100`;

    const themeRow = node.querySelector(".theme-row");
    themeRow.innerHTML = paper.themes.length
      ? paper.themes.slice(0, 8).map(t => `<span class="theme">${escapeHtml(t)}</span>`).join("")
      : `<span class="theme">No explicit ethics terms detected</span>`;

    const pubmed = node.querySelector(".pubmed-btn");
    pubmed.href = `https://pubmed.ncbi.nlm.nih.gov/${encodeURIComponent(paper.pmid)}/`;

    const toggle = node.querySelector(".abstract-toggle");
    if (paper.abstract.startsWith("No abstract")) toggle.style.display = "none";
    toggle.addEventListener("click", () => {
      card.classList.toggle("expanded");
      toggle.textContent = card.classList.contains("expanded") ? "Collapse abstract" : "Expand abstract";
    });

    resultsList.appendChild(node);
  }
}

function csvEscape(v) {
  const s = String(v ?? "");
  return `"${s.replace(/"/g, '""')}"`;
}

function exportCSV() {
  const headers = ["PMID","Title","Year","Journal","Authors","Signal Score","Ethical Intensity","Ethical Score","Maturity","Iran Relevant","Themes","PubMed URL"];
  const rows = currentPapers.map(p => [
    p.pmid, p.title, p.year, p.journal, p.authors.join("; "), p.signalScore,
    p.ethicalIntensity, p.ethicalScore, p.maturity, p.iranRelevant ? "Yes" : "No",
    p.themes.join("; "), `https://pubmed.ncbi.nlm.nih.gov/${p.pmid}/`
  ]);
  const csv = [headers, ...rows].map(row => row.map(csvEscape).join(",")).join("\n");
  const blob = new Blob([csv], {type:"text/csv;charset=utf-8"});
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `ethical-horizon-pubmed-${new Date().toISOString().slice(0,10)}.csv`;
  a.click();
  URL.revokeObjectURL(url);
}

form.addEventListener("submit", async (event) => {
  event.preventDefault();
  const from = Number(fromYear.value), to = Number(toYear.value);
  if (from > to) {
    showMessage("error", "Invalid date range", "The starting year must be earlier than or equal to the ending year.");
    return;
  }
  if (domain.value === "custom" && !customQuery.value.trim()) {
    showMessage("error", "Custom query required", "Enter a PubMed query or keyword focus before scanning.");
    return;
  }

  if (email.value.trim()) localStorage.setItem("eh_ncbi_email", email.value.trim());

  setLoading(true);
  showMessage("loading", "Scanning PubMed", "Retrieving PubMed IDs and article records, then applying the Phase I signal heuristics.");
  resultsList.innerHTML = "";

  try {
    const { count, papers } = await scanPubMed();
    currentPapers = papers;
    renderStats(count, papers);
    exportBtn.disabled = !papers.length;

    if (!papers.length) {
      showMessage("", "No PubMed results", "No records matched this query. Try a wider date range or fewer constraints.");
    } else {
      renderPapers();
    }
  } catch (err) {
    console.error(err);
    currentPapers = [];
    renderStats(0, []);
    exportBtn.disabled = true;
    showMessage("error", "PubMed request failed",
      `${err.message} If you opened this file directly and your browser blocks cross-origin requests, serve the folder through a local web server (see README.md).`);
  } finally {
    setLoading(false);
  }
});

signalFilter.addEventListener("change", renderPapers);
exportBtn.addEventListener("click", exportCSV);
