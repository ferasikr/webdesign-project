import { Store } from "./core/store.js";
import { endpoints } from "./api/endpoints.js";
import { ItemService } from "./api/item-service.js";
import { HashRouter } from "./core/router.js";

const pageSize = 6;
const currencySymbols = { USD: "$", EUR: "€", GBP: "£" };
const categoryLabels = {
  engineering: "Engineering",
  "design-product": "Design & product",
  "data-analytics": "Data & analytics",
  "cloud-infrastructure": "Cloud & infrastructure"
};
const publicData = window.__LAUNCHPAD_PUBLIC_DATA__ || {};
const initialJobs = Array.isArray(publicData.t9_jobs) ? publicData.t9_jobs : [];
const initialCompanies = Array.isArray(publicData.t9_companies) ? publicData.t9_companies : [];
const rolePage = Boolean(document.querySelector(".job, .apply-layout"));
let skipInitialRoleRender = rolePage && document.documentElement.dataset.rolePageRendered === "true";
const initialJobId = rolePage ? requestedJobId() : null;
const initialRoleJob = rolePage && initialJobId ? getInitialRoleJob(initialJobId) : null;
const store = new Store({
  jobs: rolePage ? (initialRoleJob ? [initialRoleJob] : []) : getJobsWithCompanies(initialJobs, initialCompanies),
  companies: initialCompanies,
  loading: false,
  error: rolePage && !initialRoleJob
    ? "This job could not be found. Return to the job list and choose another opportunity."
    : null
});
const cache = new Map();
const jobService = new ItemService(endpoints.jobs, cache);
const companyService = new ItemService(endpoints.companies, cache);
const applicationService = new ItemService(endpoints.applications, cache);
let applicationJobId = null;
let loadGeneration = 0;

class ListView {
  constructor(list) {
    this.list = list;
  }

  showMessage(message, isError = false) {
    showListMessage(this.list, message, isError);
  }

  render(items) {
    this.list.replaceChildren(...items);
  }
}

class Paginator {
  constructor(nav) {
    this.nav = nav;
  }

  render(totalItems, pageSizeValue, currentPage) {
    if (!this.nav) {return;}
    const totalPages = Math.max(1, Math.ceil(totalItems / pageSizeValue));
    const page = Math.min(Math.max(1, currentPage), totalPages);
    renderPagination(this.nav, totalPages, page);
  }
}

const toggle = document.querySelector(".header__toggle");
const nav = document.getElementById("main-nav");

if (toggle && nav) {
  toggle.addEventListener("click", () => {
    const isOpen = nav.classList.toggle("header__nav--open");
    toggle.setAttribute("aria-expanded", String(isOpen));
  });
}

document.addEventListener("click", (event) => {
  const button = event.target.closest(".job-card__save, .job-overview__save");
  if (!button) {return;}
  const id = Number(button.dataset.jobId);
  if (!id) {return;}
  event.preventDefault();
  const wasSaved = button.getAttribute("aria-pressed") === "true";
  const nextSaved = !wasSaved;
  button.setAttribute("aria-pressed", String(nextSaved));

  const savedIds = new Set(JSON.parse(localStorage.getItem("launchpad:saved-jobs") || "[]").map(Number));
  if (nextSaved) {savedIds.add(id);} else {savedIds.delete(id);}
  localStorage.setItem("launchpad:saved-jobs", JSON.stringify([...savedIds]));

  jobService.update(id, { saved: nextSaved }).catch((error) => {
    console.error("Could not save job:", error);
    button.setAttribute("aria-pressed", String(wasSaved));
    if (wasSaved) {savedIds.add(id);} else {savedIds.delete(id);}
    localStorage.setItem("launchpad:saved-jobs", JSON.stringify([...savedIds]));
    showAppError("Could not save this job. Your previous state was restored.", button);
  });
});

function salaryShort(job) {
  const symbol = currencySymbols[job.currency] || `${job.currency} `;
  const compact = (value) => `${symbol}${Math.round(value / 1000)}k`;
  return `${compact(job.salaryMin)} – ${compact(job.salaryMax)}`;
}

function postedLabel(date) {
  const posted = new Date(date);
  const elapsedHours = Math.max(0, Math.floor((Date.now() - posted.getTime()) / 3600000));
  if (elapsedHours < 1) {return "Just now";}
  if (elapsedHours < 24) {return `${elapsedHours}h ago`;}
  const days = Math.floor(elapsedHours / 24);
  return `${days}d ago`;
}

function getJobsWithCompanies(jobs, companies) {
  const companiesById = new Map(companies.map((company) => [Number(company.id), company]));
  return jobs.map((job) => {
    const company = companiesById.get(Number(job.companyId));
    if (!company) {
      throw new Error(`Company ${job.companyId} was not found for job ${job.id}.`);
    }
    return { ...job, company: company.name, companyTagline: company.tagline || "" };
  });
}

function getInitialRoleJob(id) {
  const job = initialJobs.find((item) => Number(item.id) === Number(id));
  return job ? getJobsWithCompanies([job], initialCompanies)[0] : null;
}

function element(tag, className, text) {
  const node = document.createElement(tag);
  if (className) {node.className = className;}
  if (text !== undefined) {node.textContent = text;}
  return node;
}

function storedIds(key) {
  return new Set(JSON.parse(localStorage.getItem(key) || "[]").map(Number));
}

function showAppError(message, source = null) {
  const target = source?.closest(".job-card, .job-overview")
    || document.querySelector("main")
    || document.body;
  let status = target.querySelector(".app-feedback");
  if (!status) {
    status = element("p", "apply-form__status apply-form__status--error app-feedback", message);
    status.setAttribute("role", "alert");
    if (target.matches("main")) {
      target.prepend(status);
    } else {
      target.appendChild(status);
    }
  }
  status.textContent = message;
}

function createCompanyLogo(company, className) {
  const slug = company.toLowerCase();
  const assetPrefix = document.getElementById("app") ? "../" : "";
  const picture = element("picture", className);
  const source = document.createElement("source");
  source.type = "image/webp";
  source.srcset = `${assetPrefix}images/companies/${slug}-1x.webp 1x, ${assetPrefix}images/companies/${slug}-2x.webp 2x`;
  const image = document.createElement("img");
  image.className = `${className}-img`;
  image.src = `${assetPrefix}images/companies/${slug}-1x.png`;
  image.srcset = `${assetPrefix}images/companies/${slug}-2x.png 2x`;
  image.width = 44;
  image.height = 44;
  image.alt = `${company} logo`;
  image.loading = "lazy";
  picture.append(source, image);
  return picture;
}

function createJobCard(job, showDescription = false, hashLink = false) {
  const article = element("article", "job-card");
  const top = element("div", "job-card__top");
  const info = element("div", "job-card__info");
  const meta = element("p", "job-card__meta");
  const time = document.createElement("time");
  time.dateTime = job.date;
  time.textContent = postedLabel(job.date);
  meta.append(document.createTextNode(`${job.company} · `), time);

  const title = element("h3", "job-card__title");
  const link = element("a", "job-card__link", job.title);
  link.href = hashLink
    ? `#/item/${encodeURIComponent(job.id)}`
    : `${document.getElementById("app") ? "../" : ""}job-details.html?id=${encodeURIComponent(job.id)}`;
  title.appendChild(link);
  info.append(meta, title, element("p", "job-card__location", job.location));
  if (showDescription) {
    info.appendChild(element("p", "job-card__description", job.description));
  }

  const save = element("button", "job-card__save");
  save.type = "button";
  save.dataset.jobId = String(job.id);
  save.setAttribute("aria-label", `Save ${job.title} at ${job.company}`);
  const savedIds = storedIds("launchpad:saved-jobs");
  save.setAttribute("aria-pressed", String(savedIds.has(Number(job.id))));
  top.append(createCompanyLogo(job.company, "job-card__logo"), info, save);

  const bottom = element("div", "job-card__bottom");
  const tags = element("ul", "job-card__tags");
  job.tags.forEach((tag) => tags.appendChild(element("li", "job-card__tag", tag)));
  bottom.append(tags, element("p", "job-card__salary", salaryShort(job)));
  article.append(top, bottom);
  return article;
}

function showListMessage(list, message, isError = false) {
  list.replaceChildren();
  const item = element("li", "", message);
  item.setAttribute("aria-live", "polite");
  if (isError) {item.setAttribute("role", "alert");}
  list.appendChild(item);
}

function renderFeatured(jobs, loading, error) {
  const list = document.querySelector(".featured .featured__list");
  if (!list) {return;}
  if (list.dataset.serverRendered === "true" && !loading && !error) {
    list.dataset.serverRendered = "false";
    syncJobButtons(list);
    return;
  }
  const view = new ListView(list);
  if (loading) {
    view.showMessage("Loading opportunities...");
  } else if (error) {
    view.showMessage(error, true);
  } else {
    const cards = jobs.filter((job) => job.featured).slice(0, 3).map((job) => {
      const item = document.createElement("li");
      item.appendChild(createJobCard(job));
      return item;
    });
    if (!cards.length) {
      view.showMessage("No featured opportunities are available.");
    } else {
      view.render(cards);
    }
  }
}

function queryValue(name) {
  return new URLSearchParams(window.location.search).get(name) || "";
}

function requestedJobId() {
  const rawId = queryValue("id");
  if (!/^\d+$/.test(rawId)) {return null;}
  const id = Number(rawId);
  return Number.isSafeInteger(id) && id > 0 ? id : null;
}

function readFilters() {
  const params = new URLSearchParams(window.location.search);
  const employment = params.getAll("employment");
  return {
    query: (params.get("q") || "").trim().toLowerCase(),
    location: (params.get("location") || "").trim().toLowerCase(),
    category: params.get("category") || "",
    workModels: params.getAll("workModel"),
    employment,
    experience: params.get("experience") || "",
    salary: Number(params.get("salary") || 0) * 1000,
    sort: params.get("sort") || "recent"
  };
}

function filterJobs(jobs, filters) {
  const matching = jobs.filter((job) => {
    const searchable = [job.title, job.company, job.description, ...job.tags].join(" ").toLowerCase();
    const location = job.location.toLowerCase();
    const workModel = String(job.workModel || location).toLowerCase();
    const workModelMatches = !filters.workModels.length || filters.workModels.some((model) => workModel.includes(model));
    return (!filters.query || searchable.includes(filters.query))
      && (!filters.location || location.includes(filters.location))
      && (!filters.category || job.category === filters.category)
      && workModelMatches
      && (!filters.employment.length || filters.employment.includes(job.employment))
      && (!filters.experience || job.experience === filters.experience)
      && (!filters.salary || job.salaryMax >= filters.salary);
  });

  if (filters.sort === "salary") {
    matching.sort((a, b) => b.salaryMin - a.salaryMin);
  } else if (filters.sort === "salary-low") {
    matching.sort((a, b) => a.salaryMin - b.salaryMin);
  } else {
    matching.sort((a, b) => new Date(b.date) - new Date(a.date));
  }
  return matching;
}

function syncJobControls(syncFilters = true, syncSearch = true) {
  const params = new URLSearchParams(window.location.search);
  if (syncFilters) {
    document.querySelectorAll(".filters input[name='workModel'], .filters input[name='employment']").forEach((input) => {
      input.checked = params.getAll(input.name).includes(input.value);
    });
    ["experience", "salary"].forEach((name) => {
      const select = document.querySelector(`.filters select[name='${name}']`);
      if (select) {select.value = params.get(name) || "";}
    });
  }
  const sort = document.querySelector(".sort select[name='sort']");
  if (sort) {sort.value = params.get("sort") || "recent";}
  if (syncSearch) {
    document.querySelectorAll(".search input[name='q'], .search input[name='location']").forEach((input) => {
      input.value = params.get(input.name) || "";
    });
  }
}

function updateQuery(values, remove = [], syncFilters = false, syncSearch = true) {
  const params = new URLSearchParams(window.location.search);
  remove.forEach((key) => params.delete(key));
  Object.entries(values).forEach(([key, value]) => {
    params.delete(key);
    if (Array.isArray(value)) {
      value.filter(Boolean).forEach((item) => params.append(key, item));
    } else if (value) {
      params.set(key, value);
    }
  });
  params.delete("page");
  const query = params.toString();
  window.history.pushState({}, "", `${window.location.pathname}${query ? `?${query}` : ""}`);
  syncJobControls(syncFilters, syncSearch);
  render();
}

function renderPagination(nav, totalPages, currentPage) {
  const list = nav.querySelector(".pagination__list");
  if (!list) {return;}
  const pageHref = (page) => {
    const params = new URLSearchParams(window.location.search);
    params.set("page", String(page));
    return `jobs.html?${params.toString()}`;
  };
  const existing = [...list.children];
  const previous = existing[0];
  const next = existing[existing.length - 1];
  const previousLink = previous.querySelector("a");
  const nextLink = next.querySelector("a");
  previousLink.href = pageHref(Math.max(1, currentPage - 1));
  previousLink.setAttribute("aria-disabled", String(currentPage <= 1));
  previousLink.tabIndex = currentPage <= 1 ? -1 : 0;
  nextLink.href = pageHref(Math.min(totalPages, currentPage + 1));
  nextLink.setAttribute("aria-disabled", String(currentPage >= totalPages));
  nextLink.tabIndex = currentPage >= totalPages ? -1 : 0;
  const pages = new Set([1, totalPages]);
  const firstNearbyPage = currentPage >= totalPages - 1
    ? Math.max(2, totalPages - 2)
    : Math.max(2, currentPage - 1);
  const lastNearbyPage = currentPage <= 2
    ? Math.min(totalPages - 1, 3)
    : Math.min(totalPages - 1, currentPage + 1);
  for (let page = firstNearbyPage; page <= lastNearbyPage; page += 1) {
    pages.add(page);
  }
  const pageItems = [];
  let previousPage = 0;
  for (const page of [...pages].sort((a, b) => a - b)) {
    if (previousPage && page - previousPage > 1) {
      const ellipsis = document.createElement("li");
      const text = element("span", "pagination__ellipsis", "...");
      text.setAttribute("aria-hidden", "true");
      ellipsis.appendChild(text);
      pageItems.push(ellipsis);
    }
    const item = document.createElement("li");
    const link = element("a", "pagination__link", String(page));
    link.href = pageHref(page);
    link.setAttribute("aria-label", `Page ${page}`);
    if (page === currentPage) {link.setAttribute("aria-current", "page");}
    item.appendChild(link);
    pageItems.push(item);
    previousPage = page;
  }
  list.replaceChildren(previous, ...pageItems, next);
  nav.hidden = totalPages <= 1;
}

function renderJobs(jobs, loading, error) {
  const list = document.querySelector(".results__list");
  if (!list) {return;}
  const view = new ListView(list);
  const nav = document.querySelector(".pagination");
  const filters = readFilters();
  const matched = filterJobs(jobs, filters);
  const totalPages = Math.max(1, Math.ceil(matched.length / pageSize));
  const requestedPage = Math.max(1, Number(queryValue("page")) || 1);
  const page = Math.min(requestedPage, totalPages);
  const start = (page - 1) * pageSize;
  const visible = matched.slice(start, start + pageSize);

  document.querySelectorAll("[data-job-count]").forEach((node) => {
    node.textContent = String(matched.length);
  });
  const total = document.querySelector("[data-total-jobs]");
  if (total) {total.textContent = String(matched.length);}
  const range = document.querySelector("[data-showing-range]");
  if (range) {range.textContent = matched.length ? `${start + 1}–${start + visible.length}` : "0–0";}

  if (list.dataset.serverRendered === "true" && !loading && !error && !window.location.search) {
    list.dataset.serverRendered = "false";
    syncJobButtons(list);
  } else if (loading) {
    view.showMessage("Loading opportunities...");
  } else if (error) {
    view.showMessage(error, true);
  } else {
    const cards = visible.map((job) => {
      const item = document.createElement("li");
      item.appendChild(createJobCard(job, true));
      return item;
    });
    if (!visible.length) {
      view.showMessage("No jobs match your search. Try changing your filters.");
    } else {
      view.render(cards);
    }
  }
  if (nav && !loading && !error) {
    const paginator = new Paginator(nav);
    paginator.render(matched.length, pageSize, page);
  } else if (nav) {
    nav.hidden = true;
  }
}

function renderCategoryCounts(jobs) {
  const counts = jobs.reduce((result, job) => {
    result[job.category] = (result[job.category] || 0) + 1;
    return result;
  }, {});
  document.querySelectorAll("[data-category-count]").forEach((node) => {
    node.textContent = String(counts[node.dataset.categoryCount] || 0);
  });
}

function syncJobButtons(container) {
  const savedIds = storedIds("launchpad:saved-jobs");
  container.querySelectorAll(".job-card__save[data-job-id]").forEach((button) => {
    button.setAttribute("aria-pressed", String(savedIds.has(Number(button.dataset.jobId))));
  });
}

function renderHomeStats(jobs, companies) {
  const openRoles = document.querySelector("[data-stat='open-roles']");
  const startups = document.querySelector("[data-stat='startups']");
  const remoteRoles = document.querySelector("[data-stat='remote-friendly']");
  if (openRoles) {openRoles.textContent = String(jobs.length);}
  if (startups) {startups.textContent = String(companies.length);}
  if (remoteRoles) {
    const remoteCount = jobs.filter((job) => (job.workModel || job.location).toLowerCase().includes("remote")).length;
    remoteRoles.textContent = `${jobs.length ? Math.round((remoteCount / jobs.length) * 100) : 0}%`;
  }
}

function setJobLogos(company) {
  if (!company) {return;}
  document.querySelectorAll(".job__logo, .apply-summary__logo").forEach((picture) => {
    const slug = company.toLowerCase();
    const source = picture.querySelector("source");
    const image = picture.querySelector("img");
    if (!source || !image) {return;}
    source.srcset = `images/companies/${slug}-1x.webp 1x, images/companies/${slug}-2x.webp 2x`;
    image.src = `images/companies/${slug}-1x.png`;
    image.srcset = `images/companies/${slug}-2x.png 2x`;
    image.alt = `${company} logo`;
  });
}

function clearJobLogos(selector) {
  document.querySelectorAll(selector).forEach((picture) => {
    picture.querySelector("source")?.removeAttribute("srcset");
    const image = picture.querySelector("img");
    if (image) {
      image.removeAttribute("src");
      image.removeAttribute("srcset");
      image.alt = "";
    }
  });
}

function clearJobDetails(article, categoryLink) {
  article.querySelectorAll("[data-job-field]").forEach((node) => {
    node.textContent = "";
    if (node.dataset.jobField === "companyTagline") {node.hidden = true;}
    if (node.dataset.jobField === "postedAt") {node.removeAttribute("datetime");}
  });
  article.querySelectorAll("[data-job-list-field]").forEach((list) => list.replaceChildren());
  article.querySelector(".job__tags")?.replaceChildren();
  article.querySelectorAll("[data-job-section]").forEach((section) => {section.hidden = true;});
  article.querySelectorAll(".job-overview__value:not([data-i18n])").forEach((value) => {value.textContent = "";});
  const teamOverview = article.querySelector("[data-team-overview]");
  if (teamOverview) {teamOverview.hidden = true;}
  const saveButton = article.querySelector(".job-overview__save");
  if (saveButton) {
    saveButton.disabled = true;
    saveButton.removeAttribute("data-job-id");
    saveButton.removeAttribute("aria-pressed");
  }
  clearJobLogos(".job__logo");
  if (categoryLink) {
    categoryLink.hidden = true;
    categoryLink.removeAttribute("href");
    categoryLink.textContent = "";
  }
  document.querySelector('script[type="application/ld+json"]')?.remove();
}

function renderJobDetails(jobs, loading, error) {
  const article = document.querySelector(".job");
  const status = document.getElementById("job-status");
  if (!article) {return;}
  document.title = "Job details | Launchpad";
  const categoryLink = document.querySelector("[data-job-category-link]");
  const applyLink = document.querySelector("[data-job-apply-link]");
  const id = requestedJobId();
  if (applyLink && id) {
    applyLink.href = `apply.html?id=${encodeURIComponent(id)}`;
  } else if (applyLink) {
    applyLink.removeAttribute("href");
  }
  const job = id && jobs.find((item) => Number(item.id) === id);
  if (loading || error || !job) {
    clearJobDetails(article, categoryLink);
    if (status) {
      status.hidden = Boolean(loading);
      status.textContent = loading
        ? ""
        : error || "This job could not be found. Return to the job list and choose another opportunity.";
    }
    return;
  }
  article.querySelectorAll("[data-job-field]").forEach((node) => {
    const field = node.dataset.jobField;
    const values = {
      company: job.company,
      companyTagline: job.companyTagline,
      title: job.title,
      location: job.location,
      salary: salaryShort(job),
      about: job.about || job.description,
      postedAt: job.date ? `Posted ${postedLabel(job.date)}` : "",
      experience: job.experience
        ? `${job.experience[0].toUpperCase()}${job.experience.slice(1)}${Number(job.id) === 1 ? " · 4+ years" : ""}`
        : ""
    };
    if (values[field] !== undefined) {
      node.textContent = values[field];
      if (field === "companyTagline") {node.hidden = !values[field];}
    }
    if (field === "postedAt") {node.dateTime = job.date;}
  });
  const tags = document.querySelector(".job__tags");
  if (tags) {
    tags.replaceChildren(...job.tags.map((tag) => element("li", "job__tag", tag)));
  }
  const aboutSection = article.querySelector('[data-job-section="about"]');
  if (aboutSection) {aboutSection.hidden = !(job.about || job.description);}
  ["responsibilities", "requirements", "benefits"].forEach((field) => {
    const section = article.querySelector(`[data-job-section="${field}"]`);
    const list = article.querySelector(`[data-job-list-field="${field}"]`);
    const values = job[field] || [];
    if (section) {section.hidden = !values.length;}
    if (list) {list.replaceChildren(...values.map((value) => element("li", "", value)));}
  });
  const niceToHaveSection = article.querySelector('[data-job-section="niceToHave"]');
  const niceToHaveList = article.querySelector('[data-job-list-field="niceToHave"]');
  if (niceToHaveSection) {niceToHaveSection.hidden = !job.niceToHave?.length;}
  if (niceToHaveList) {
    niceToHaveList.replaceChildren(...(job.niceToHave || []).map((value) => element("li", "", value)));
  }
  const overviewValues = article.querySelectorAll(".job-overview__value");
  if (overviewValues[0]) {overviewValues[0].textContent = `${salaryShort(job)} / year`;}
  if (overviewValues[2]) {overviewValues[2].textContent = job.employment === "full-time" ? "Full-time" : job.employment;}
  const teamOverview = article.querySelector("[data-team-overview]");
  if (teamOverview) {teamOverview.hidden = Number(job.id) !== 1;}
  const saveButton = article.querySelector(".job-overview__save");
  if (saveButton) {
    saveButton.disabled = false;
    saveButton.dataset.jobId = String(job.id);
    const savedIds = new Set(JSON.parse(localStorage.getItem("launchpad:saved-jobs") || "[]").map(Number));
    saveButton.setAttribute("aria-pressed", String(savedIds.has(Number(job.id))));
  }
  setJobLogos(job.company);
  if (categoryLink) {
    categoryLink.href = `jobs.html?category=${encodeURIComponent(job.category)}`;
    categoryLink.textContent = categoryLabels[job.category] || "All jobs";
    categoryLink.hidden = false;
  }
  let structuredData = document.querySelector('script[type="application/ld+json"]');
  if (!structuredData) {
    structuredData = document.createElement("script");
    structuredData.type = "application/ld+json";
    document.head.appendChild(structuredData);
  }
  const posting = {
    "@context": "https://schema.org",
    "@type": "JobPosting",
    title: job.title,
    description: job.about || job.description,
    datePosted: job.date.slice(0, 10),
    employmentType: job.employment.toUpperCase().replace("-", "_"),
    experienceRequirements: job.experience,
    skills: job.tags.join(", "),
    hiringOrganization: {
      "@type": "Organization",
      name: job.company,
      description: job.companyTagline,
      logo: `https://ferasikr.github.io/webdesign-project/images/companies/${job.company.toLowerCase()}-2x.png`
    },
    baseSalary: {
      "@type": "MonetaryAmount",
      currency: job.currency,
      value: {
        "@type": "QuantitativeValue",
        minValue: job.salaryMin,
        maxValue: job.salaryMax,
        unitText: "YEAR"
      }
    }
  };
  if (job.workModel === "remote") {posting.jobLocationType = "TELECOMMUTE";}
  structuredData.textContent = JSON.stringify(posting);
  document.title = `${job.title} at ${job.company} | Launchpad`;
  if (status) {
    status.hidden = true;
    status.textContent = "";
  }
}

function renderApply(jobs, loading, error) {
  const layout = document.querySelector(".apply-layout");
  if (!layout) {return;}
  const status = document.getElementById("apply-job-error");
  const submitButton = layout.querySelector(".apply-form button[type='submit']");
  const id = requestedJobId();
  const job = id && jobs.find((item) => Number(item.id) === id);
  const isReady = !loading && !error && Boolean(job);
  applicationJobId = null;
  if (submitButton) {submitButton.disabled = !isReady;}
  if (!isReady) {
    document.title = "Apply | Launchpad";
    document.querySelectorAll(".apply-intro [data-job-field], .apply-layout [data-job-field]").forEach((node) => {
      node.textContent = "";
    });
    document.querySelector(".apply-summary__tags")?.replaceChildren();
    clearJobLogos(".apply-summary__logo");
    document.querySelectorAll(".apply-form__actions a, .back-link").forEach((link) => {
      if (id) {
        link.href = `job-details.html?id=${encodeURIComponent(id)}`;
      } else {
        link.removeAttribute("href");
      }
    });
    if (status) {
      status.hidden = Boolean(loading);
      status.textContent = loading
        ? ""
        : error || "This job could not be found. Return to the job list and choose another opportunity.";
    }
    return;
  }

  document.querySelectorAll(".apply-intro [data-job-field], .apply-layout [data-job-field]").forEach((node) => {
    const value = { company: job.company, title: job.title, location: job.location, salary: `${salaryShort(job)} / year` }[node.dataset.jobField];
    if (value) {node.textContent = value;}
  });
  const tags = document.querySelector(".apply-summary__tags");
  if (tags) {tags.replaceChildren(...job.tags.map((tag) => element("li", "apply-summary__tag", tag)));}
  const company = job.company;
  setJobLogos(company);
  applicationJobId = Number(job.id);
  if (status) {
    status.hidden = true;
    status.textContent = "";
  }
  document.title = `Apply for ${job.title} at ${company} | Launchpad`;
}

function renderStarterApp(jobs, loading, error, itemId = null) {
  const root = document.getElementById("app");
  if (!root) {return;}
  if (itemId === null && root.dataset.serverRendered === "true" && !loading && !error) {
    root.dataset.serverRendered = "false";
    syncJobButtons(root);
    return;
  }
  root.dataset.serverRendered = "false";
  root.replaceChildren();
  if (loading || error) {
    root.textContent = error || "Loading opportunities...";
    if (error) {root.setAttribute("role", "alert");}
    return;
  }
  root.removeAttribute("role");
  if (itemId !== null) {
    const job = jobs.find((item) => String(item.id) === String(itemId));
    if (!job) {
      root.textContent = "Job not found.";
      root.setAttribute("role", "alert");
      return;
    }
    const back = element("a", "back-link", "All roles");
    back.href = "#/list";
    root.append(back, createJobCard(job, true));
    return;
  }
  const list = element("ul", "featured__list");
  jobs.forEach((job) => {
    const item = element("li");
    item.appendChild(createJobCard(job, true, true));
    list.appendChild(item);
  });
  root.appendChild(list);
}

function render() {
  const { jobs, companies, loading, error } = store.get();
  if (skipInitialRoleRender) {
    skipInitialRoleRender = false;
    if (document.querySelector(".apply-layout")) {
      const job = jobs.find((item) => Number(item.id) === initialJobId);
      applicationJobId = job ? Number(job.id) : null;
      const submitButton = document.querySelector(".apply-form button[type='submit']");
      if (submitButton) {submitButton.disabled = !job;}
    }
    return;
  }
  const readyJobs = error ? [] : jobs;
  renderCategoryCounts(readyJobs);
  renderHomeStats(readyJobs, companies);
  renderFeatured(readyJobs, loading, error);
  renderJobs(readyJobs, loading, error);
  renderJobDetails(readyJobs, loading, error);
  renderApply(readyJobs, loading, error);
}

function bindJobSearch() {
  document.querySelectorAll(".search").forEach((form) => {
    form.addEventListener("submit", (event) => {
      if (!document.querySelector(".results__list")) {return;}
      event.preventDefault();
      const data = new FormData(form);
      updateQuery({ q: data.get("q"), location: data.get("location") });
    });
  });

  const filters = document.querySelector(".filters");
  if (filters) {
    const showButton = filters.querySelector(".filters__submit");
    if (showButton) {showButton.textContent = "Show";}

    filters.addEventListener("submit", (event) => {
      event.preventDefault();
      const values = {};
      new FormData(filters).forEach((value, key) => {
        if (!values[key]) {values[key] = [];}
        values[key].push(value);
      });
      updateQuery(values, ["workModel", "employment", "experience", "salary"], true, false);
    });
    filters.addEventListener("reset", () => {
      window.setTimeout(() => {
        updateQuery({}, ["q", "location", "category", "workModel", "employment", "experience", "salary", "sort"], true);
      });
    });
  }

  const sort = document.querySelector(".sort select[name='sort']");
  if (sort) {
    sort.addEventListener("change", () => updateQuery({ sort: sort.value }, [], false, false));
  }

  const pagination = document.querySelector(".pagination");
  if (pagination) {
    pagination.addEventListener("click", (event) => {
      const link = event.target.closest("a");
      if (!link || link.getAttribute("aria-disabled") === "true") {return;}
      const page = new URL(link.href).searchParams.get("page");
      if (!page) {return;}
      event.preventDefault();
      const params = new URLSearchParams(window.location.search);
      params.set("page", page);
      window.history.pushState({}, "", `${window.location.pathname}?${params.toString()}`);
      render();
      const results = document.querySelector(".results");
      if (results) {
        results.scrollIntoView({ behavior: "smooth", block: "start" });
      }
    });
  }

  window.addEventListener("popstate", () => {
    syncJobControls();
    if (document.querySelector(".job, .apply-layout")) {
      const selectedJob = getInitialRoleJob(requestedJobId());
      store.set({
        jobs: selectedJob ? [selectedJob] : [],
        companies: initialCompanies,
        loading: false,
        error: selectedJob
          ? null
          : "This job could not be found. Return to the job list and choose another opportunity."
      });
      loadJobs();
    } else {
      render();
    }
  });
  syncJobControls();
}

async function loadJobs() {
  const generation = ++loadGeneration;
  const isRolePage = Boolean(document.querySelector(".job, .apply-layout"));
  const id = isRolePage ? requestedJobId() : null;
  if (isRolePage && !id) {
    store.set({
      jobs: [],
      companies: [],
      loading: false,
      error: "This job could not be found. Return to the job list and choose another opportunity."
    });
    return;
  }

  try {
    let jobs;
    let companies;
    if (isRolePage) {
      const [job, companyRecords] = await Promise.all([
        jobService.getById(id),
        companyService.getAll()
      ]);
      if (generation !== loadGeneration) {return;}
      if (!Array.isArray(companyRecords)) {throw new Error("The companies API returned an invalid response.");}
      if (!job || Number(job.id) !== id) {
        if (store.get().jobs.some((item) => Number(item.id) === id)) {
          console.error("The selected job was not found by json-server; retaining the published job data.");
          return;
        }
        store.set({
          jobs: [],
          companies: companyRecords,
          loading: false,
          error: "This job could not be found. Return to the job list and choose another opportunity."
        });
        return;
      }
      jobs = getJobsWithCompanies([job], companyRecords);
      companies = companyRecords;
    } else {
        const [jobRecords, companyRecords] = await Promise.all([
          jobService.getAll(),
          companyService.getAll()
        ]);
      if (!Array.isArray(jobRecords)) {throw new Error("The jobs API returned an invalid response.");}
      if (!Array.isArray(companyRecords)) {throw new Error("The companies API returned an invalid response.");}
      jobs = getJobsWithCompanies(jobRecords, companyRecords);
      companies = companyRecords;
    }
    if (generation !== loadGeneration) {return;}
    const current = store.get();
    if (isRolePage) {return;}
    if (JSON.stringify(current.jobs) !== JSON.stringify(jobs)
      || JSON.stringify(current.companies) !== JSON.stringify(companies)
      || current.loading
      || current.error) {
      store.set({ jobs, companies, loading: false, error: null });
    }
  } catch (error) {
    if (generation !== loadGeneration) {return;}
    const notFound = isRolePage && error.response?.status === 404;
    if (!notFound) {console.error("Could not load jobs from json-server:", error);}
    const current = store.get();
    if (isRolePage) {
      if (notFound && current.jobs.some((item) => Number(item.id) === id)) {
        console.error("The selected job could not be verified by json-server; retaining the published job data.");
      }
      return;
    }
    if (notFound) {
      store.set({
        jobs: [],
        companies: current.companies,
        loading: false,
        error: "This job could not be found. Return to the job list and choose another opportunity."
      });
    } else if (current.loading) {
      store.set({
        jobs: current.jobs,
        companies: current.companies,
        loading: false,
        error: "Could not load opportunities. Showing the saved project data; refresh when the API is available."
      });
    } else {
      showAppError("Could not refresh opportunities from json-server. Showing the saved project data.");
    }
  }
}

function bindApplicationForm() {
  const form = document.querySelector(".apply-form");
  if (!form) {return;}
  form.noValidate = false;
  form.querySelectorAll("[required]").forEach((field) => {
    field.addEventListener("invalid", () => {
      field.setCustomValidity(field.validity.valueMissing ? "This field is required." : "Please enter a valid value.");
    });
    field.addEventListener("input", () => field.setCustomValidity(""));
  });

  let status = form.querySelector(".apply-form__status");
  if (!status) {
    status = element("p", "apply-form__status");
    status.setAttribute("role", "status");
    status.setAttribute("aria-live", "polite");
    form.appendChild(status);
  }

  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    const submittedJobId = applicationJobId;
    if (submittedJobId === null) {
      status.className = "apply-form__status apply-form__status--error";
      status.setAttribute("role", "alert");
      status.textContent = "The selected job is not ready. Refresh the page and try again.";
      return;
    }
    const cv = form.elements.cv;
    if (cv.files[0] && cv.files[0].size > 5 * 1024 * 1024) {
      status.className = "apply-form__status apply-form__status--error";
      status.textContent = "The CV must be 5 MB or smaller.";
      cv.focus();
      return;
    }
    if (!form.reportValidity()) {return;}

    const data = new FormData(form);
    let cvData = "";
    const cvFile = cv.files[0];
    if (cvFile) {
      try {
        cvData = await new Promise((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => resolve(String(reader.result));
          reader.onerror = () => reject(reader.error);
          reader.readAsDataURL(cvFile);
        });
      } catch (error) {
        console.error("Could not read application CV:", error);
        status.className = "apply-form__status apply-form__status--error";
        status.setAttribute("role", "alert");
        status.textContent = "Could not read your CV. Please choose the file again.";
        return;
      }
    }
    const payload = {
      jobId: submittedJobId,
      fullName: data.get("fullName"),
      email: data.get("email"),
      phone: data.get("phone") || "",
      yearsExperience: data.get("yearsExperience") === "" ? null : Number(data.get("yearsExperience")),
      portfolio: data.get("portfolio") || "",
      coverLetter: data.get("coverLetter") || "",
      cvName: cvFile?.name || "",
      cvType: cvFile?.type || "",
      cvSize: cvFile?.size || 0,
      cvData,
      consent: data.get("consent") === "on",
      date: new Date().toISOString()
    };

    status.className = "apply-form__status";
    status.textContent = "Sending application...";
    try {
      await applicationService.create(payload);
      try {
        const applications = JSON.parse(localStorage.getItem("launchpad:applications") || "[]")
          .map((application) => {
            const localCopy = { ...application };
            delete localCopy.cvData;
            return localCopy;
          });
        const localCopy = { ...payload };
        delete localCopy.cvData;
        applications.push(localCopy);
        localStorage.setItem("launchpad:applications", JSON.stringify(applications));
        status.className = "apply-form__status apply-form__status--success";
        status.textContent = "Application submitted successfully. A copy was saved without the CV file.";
      } catch (storageError) {
        console.error("Application was submitted, but its local copy could not be saved:", storageError);
        status.className = "apply-form__status apply-form__status--error";
        status.textContent = "Application submitted, but its local copy could not be saved on this device.";
      }
      form.reset();
    } catch (error) {
      console.error("Could not submit application:", error);
      status.className = "apply-form__status apply-form__status--error";
      status.textContent = "Could not submit the application. Make sure the local API server is running.";
    }
  });
}

bindApplicationForm();

const hashRouter = document.getElementById("app")
  ? new HashRouter({
    home: () => {
      const { jobs, loading, error } = store.get();
      renderStarterApp(jobs, loading, error);
    },
    list: () => {
      const { jobs, loading, error } = store.get();
      renderStarterApp(jobs, loading, error);
    },
    item: (id) => {
      const { jobs, loading, error } = store.get();
      renderStarterApp(jobs, loading, error, id);
    },
    notFound: (route) => {
      const root = document.getElementById("app");
      if (root) {
        root.textContent = `Page not found: ${route}`;
        root.setAttribute("role", "alert");
      }
    }
  })
  : null;

store.subscribe(() => {
  render();
  if (hashRouter) {hashRouter.resolve();}
});
bindJobSearch();
render();
if (hashRouter) {hashRouter.start();}

loadJobs();
