import { Store } from "./core/store.js";
import { api } from "./api/http.js";
import { endpoints } from "./api/endpoints.js";

const pageSize = 3;
const currencySymbols = { USD: "$", EUR: "€", GBP: "£" };
const store = new Store({ jobs: [], companies: [], loading: true, error: null });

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
  const isSaved = button.getAttribute("aria-pressed") === "true";
  button.setAttribute("aria-pressed", String(!isSaved));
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

function element(tag, className, text) {
  const node = document.createElement(tag);
  if (className) {node.className = className;}
  if (text !== undefined) {node.textContent = text;}
  return node;
}

function createCompanyLogo(company, className) {
  const slug = company.toLowerCase();
  const picture = element("picture", className);
  const source = document.createElement("source");
  source.type = "image/webp";
  source.srcset = `images/companies/${slug}-1x.webp 1x, images/companies/${slug}-2x.webp 2x`;
  const image = document.createElement("img");
  image.className = `${className}-img`;
  image.src = `images/companies/${slug}-1x.png`;
  image.srcset = `images/companies/${slug}-2x.png 2x`;
  image.width = 44;
  image.height = 44;
  image.alt = `${company} logo`;
  image.loading = "lazy";
  picture.append(source, image);
  return picture;
}

function createJobCard(job, showDescription = false) {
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
  link.href = `job-details.html?id=${encodeURIComponent(job.id)}`;
  title.appendChild(link);
  info.append(meta, title, element("p", "job-card__location", job.location));
  if (showDescription) {
    info.appendChild(element("p", "job-card__description", job.description));
  }

  const save = element("button", "job-card__save");
  save.type = "button";
  save.setAttribute("aria-label", `Save ${job.title} at ${job.company}`);
  save.setAttribute("aria-pressed", "false");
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
  const list = document.querySelector(".featured__list");
  if (!list) {return;}
  if (loading) {
    showListMessage(list, "Loading opportunities...");
  } else if (error) {
    showListMessage(list, error, true);
  } else {
    list.replaceChildren(...jobs.filter((job) => job.featured).slice(0, 3).map((job) => {
      const item = document.createElement("li");
      item.appendChild(createJobCard(job));
      return item;
    }));
    if (!list.childElementCount) {showListMessage(list, "No featured opportunities are available.");}
  }
}

function queryValue(name) {
  return new URLSearchParams(window.location.search).get(name) || "";
}

function readFilters() {
  const params = new URLSearchParams(window.location.search);
  const employment = params.getAll("employment");
  return {
    query: (params.get("q") || "").trim().toLowerCase(),
    location: (params.get("location") || "").trim().toLowerCase(),
    category: params.get("category") || "",
    workModels: params.getAll("workModel"),
    employment: employment.length ? employment : ["full-time"],
    experience: params.get("experience") || "",
    salary: Number(params.get("salary") || 0) * 1000,
    sort: params.get("sort") || "recent"
  };
}

function filterJobs(jobs, filters) {
  const matching = jobs.filter((job) => {
    const searchable = [job.title, job.company, job.description, ...job.tags].join(" ").toLowerCase();
    const location = job.location.toLowerCase();
    const workModelMatches = !filters.workModels.length || filters.workModels.some((model) => location.includes(model));
    return (!filters.query || searchable.includes(filters.query))
      && (!filters.location || location.includes(filters.location))
      && (!filters.category || job.category === filters.category)
      && workModelMatches
      && filters.employment.includes(job.employment)
      && (!filters.experience || job.experience === filters.experience)
      && (!filters.salary || job.salaryMax >= filters.salary);
  });

  if (filters.sort === "salary") {
    matching.sort((a, b) => b.salaryMin - a.salaryMin);
  } else {
    matching.sort((a, b) => new Date(b.date) - new Date(a.date));
  }
  return matching;
}

function syncJobControls() {
  const params = new URLSearchParams(window.location.search);
  document.querySelectorAll(".filters input[name='workModel']").forEach((input) => {
    input.checked = params.getAll("workModel").includes(input.value);
  });
  document.querySelectorAll(".filters input[name='employment']").forEach((input) => {
    const selected = params.getAll("employment");
    input.checked = selected.length ? selected.includes(input.value) : input.value === "full-time";
  });
  ["experience", "salary"].forEach((name) => {
    const select = document.querySelector(`.filters select[name='${name}']`);
    if (select) {select.value = params.get(name) || "";}
  });
  const sort = document.querySelector(".sort select[name='sort']");
  if (sort) {sort.value = params.get("sort") || "recent";}
  document.querySelectorAll(".search input[name='q'], .search input[name='location']").forEach((input) => {
    input.value = params.get(input.name) || "";
  });
}

function updateQuery(values, remove = []) {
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
  syncJobControls();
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
  list.replaceChildren(previous, next);
  const previousLink = previous.querySelector("a");
  const nextLink = next.querySelector("a");
  previousLink.href = pageHref(Math.max(1, currentPage - 1));
  previousLink.setAttribute("aria-disabled", String(currentPage <= 1));
  previousLink.tabIndex = currentPage <= 1 ? -1 : 0;
  nextLink.href = pageHref(Math.min(totalPages, currentPage + 1));
  nextLink.setAttribute("aria-disabled", String(currentPage >= totalPages));
  nextLink.tabIndex = currentPage >= totalPages ? -1 : 0;
  for (let page = 1; page <= totalPages; page += 1) {
    const item = document.createElement("li");
    const link = element("a", "pagination__link", String(page));
    link.href = pageHref(page);
    link.setAttribute("aria-label", `Page ${page}`);
    if (page === currentPage) {link.setAttribute("aria-current", "page");}
    item.appendChild(link);
    list.insertBefore(item, next);
  }
  nav.hidden = totalPages <= 1;
}

function renderJobs(jobs, loading, error) {
  const list = document.querySelector(".results__list");
  if (!list) {return;}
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

  if (loading) {
    showListMessage(list, "Loading opportunities...");
  } else if (error) {
    showListMessage(list, error, true);
  } else {
    list.replaceChildren(...visible.map((job) => {
      const item = document.createElement("li");
      item.appendChild(createJobCard(job, true));
      return item;
    }));
    if (!visible.length) {showListMessage(list, "No jobs match your search. Try changing your filters.");}
  }
  if (nav && !loading && !error) {
    renderPagination(nav, totalPages, page);
  } else if (nav) {
    nav.hidden = true;
  }
}

function setJobLogos(company) {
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

function showJobError(message) {
  const article = document.querySelector(".job");
  const layout = document.querySelector(".apply-layout");
  const target = article || layout;
  if (!target) {return;}
  target.hidden = true;
  const notice = element("p", "job__load-error", message);
  notice.setAttribute("role", "alert");
  target.parentElement.insertBefore(notice, target);
}

function renderJobDetails(jobs, companies, loading, error) {
  if (!document.querySelector(".job")) {return;}
  if (loading) {return;}
  if (error) {
    showJobError(error);
    return;
  }
  const id = Number(queryValue("id")) || 1;
  const job = jobs.find((item) => Number(item.id) === id);
  if (!job) {
    showJobError("This job could not be found. Return to the job list and choose another opportunity.");
    return;
  }
  document.querySelector(".job").hidden = false;
  document.querySelectorAll("[data-job-field]").forEach((node) => {
    const field = node.dataset.jobField;
    const values = {
      company: job.company,
      companyTagline: job.companyTagline,
      title: job.title,
      location: job.location,
      salary: salaryShort(job),
      about: job.about || job.description,
      postedAt: `Posted ${postedLabel(job.date)}`,
      experience: `${job.experience[0].toUpperCase()}${job.experience.slice(1)}${Number(job.id) === 1 ? " · 4+ years" : ""}`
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
  ["responsibilities", "requirements", "benefits"].forEach((field) => {
    const section = document.querySelector(`[data-job-section="${field}"]`);
    const list = document.querySelector(`[data-job-list-field="${field}"]`);
    const values = job[field] || [];
    if (section) {section.hidden = !values.length;}
    if (list) {list.replaceChildren(...values.map((value) => element("li", "", value)));}
  });
  const overviewValues = document.querySelectorAll(".job-overview__value");
  if (overviewValues[0]) {overviewValues[0].textContent = `${salaryShort(job)} / year`;}
  if (overviewValues[2]) {overviewValues[2].textContent = job.employment === "full-time" ? "Full-time" : job.employment;}
  const teamOverview = document.querySelector("[data-team-overview]");
  if (teamOverview) {teamOverview.hidden = Number(job.id) !== 1;}
  const applyLink = document.querySelector("[data-job-apply-link]");
  if (applyLink) {applyLink.href = `apply.html?id=${encodeURIComponent(job.id)}`;}
  const company = companies.find((item) => Number(item.id) === Number(job.companyId));
  if (company) {setJobLogos(company.name);}
  const structuredData = document.querySelector('script[type="application/ld+json"]');
  if (structuredData) {
    const posting = JSON.parse(structuredData.textContent);
    posting.title = job.title;
    posting.description = job.description;
    posting.datePosted = job.date.slice(0, 10);
    posting.employmentType = job.employment.toUpperCase().replace("-", "_");
    posting.skills = job.tags.join(", ");
    posting.hiringOrganization.name = job.company;
    posting.hiringOrganization.description = job.companyTagline;
    posting.hiringOrganization.logo = `https://ferasikr.github.io/webdesign-project/images/companies/${job.company.toLowerCase()}-2x.png`;
    posting.baseSalary.currency = job.currency;
    posting.baseSalary.value.minValue = job.salaryMin;
    posting.baseSalary.value.maxValue = job.salaryMax;
    structuredData.textContent = JSON.stringify(posting);
  }
  document.title = `${job.title} at ${job.company} | Launchpad`;
}

function renderApply(jobs, loading, error) {
  if (!document.querySelector(".apply-layout")) {return;}
  if (loading) {return;}
  if (error) {
    showJobError(error);
    return;
  }
  const id = Number(queryValue("id")) || 1;
  const job = jobs.find((item) => Number(item.id) === id);
  if (!job) {
    showJobError("This job could not be found. Return to the job list and choose another opportunity.");
    return;
  }
  document.querySelector(".apply-layout").hidden = false;
  document.querySelectorAll("[data-job-field]").forEach((node) => {
    const value = { company: job.company, title: job.title, location: job.location, salary: `${salaryShort(job)} / year` }[node.dataset.jobField];
    if (value) {node.textContent = value;}
  });
  const tags = document.querySelector(".apply-summary__tags");
  if (tags) {tags.replaceChildren(...job.tags.map((tag) => element("li", "apply-summary__tag", tag)));}
  const company = job.company;
  setJobLogos(company);
  document.querySelectorAll(".apply-form__actions a, .back-link").forEach((link) => {
    link.href = `job-details.html?id=${encodeURIComponent(job.id)}`;
  });
  document.title = `Apply for ${job.title} at ${company} | Launchpad`;
}

function renderStarterApp(jobs, loading, error) {
  const root = document.getElementById("app");
  if (!root) {return;}
  root.replaceChildren();
  if (loading || error) {
    root.textContent = error || "Loading opportunities...";
    return;
  }
  const list = element("div", "home__grid");
  jobs.forEach((job) => list.appendChild(createJobCard(job, true)));
  root.appendChild(list);
}

function render() {
  const { jobs, companies, loading, error } = store.get();
  const readyJobs = error ? [] : jobs;
  renderFeatured(readyJobs, loading, error);
  renderJobs(readyJobs, loading, error);
  renderJobDetails(readyJobs, companies, loading, error);
  renderApply(readyJobs, loading, error);
  renderStarterApp(readyJobs, loading, error);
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
    filters.addEventListener("submit", (event) => {
      event.preventDefault();
      const values = {};
      new FormData(filters).forEach((value, key) => {
        if (!values[key]) {values[key] = [];}
        values[key].push(value);
      });
      updateQuery(values, ["workModel", "employment", "experience", "salary"]);
    });
    filters.addEventListener("reset", () => {
      window.setTimeout(() => {
        updateQuery({}, ["workModel", "employment", "experience", "salary"]);
      });
    });
  }

  const sort = document.querySelector(".sort select[name='sort']");
  if (sort) {
    sort.addEventListener("change", () => updateQuery({ sort: sort.value }));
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
    });
  }

  window.addEventListener("popstate", () => {
    syncJobControls();
    render();
  });
  syncJobControls();
}

store.subscribe(render);
bindJobSearch();
render();

api.get(endpoints.jobs)
  .then(async ({ data: jobs }) => {
    if (!Array.isArray(jobs)) {throw new Error("The jobs API returned an invalid response.");}
    const { data: companies } = await api.get(endpoints.companies);
    if (!Array.isArray(companies)) {throw new Error("The companies API returned an invalid response.");}
    store.set({ jobs: getJobsWithCompanies(jobs, companies), companies, loading: false, error: null });
  })
  .catch((error) => {
    console.error("Could not load jobs from json-server:", error);
    store.set({
      loading: false,
      error: "Could not load opportunities. Make sure the local API server is running, then refresh the page."
    });
  });
