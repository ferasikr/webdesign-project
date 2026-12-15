import { defineConfig } from "vite";
import { ViteEjsPlugin } from "vite-plugin-ejs";
import { readFileSync } from "node:fs";
import { focusAreas } from "./data/focus.js";
const initialDatabase = JSON.parse(readFileSync(new URL("./api/db.json", import.meta.url), "utf8"));

const initialCompanies = initialDatabase.t9_companies.map(({ id, name, tagline }) => ({
  id,
  name,
  tagline: tagline || ""
}));
const publicJobFields = [
  "id",
  "title",
  "companyId",
  "location",
  "salaryMin",
  "salaryMax",
  "currency",
  "tags",
  "date",
  "description",
  "category",
  "experience",
  "employment",
  "featured",
  "about",
  "responsibilities",
  "requirements",
  "benefits",
  "niceToHave",
  "workModel"
];
const initialJobs = initialDatabase.t9_jobs.map((record) => {
  const job = Object.fromEntries(publicJobFields.map((field) => [field, record[field]]));
  const company = initialCompanies.find((item) => Number(item.id) === Number(job.companyId));
  const currencySymbols = { USD: "$", EUR: "€", GBP: "£" };
  const symbol = currencySymbols[job.currency] || `${job.currency} `;
  const compact = (value) => `${symbol}${Math.round(value / 1000)}k`;
  const elapsedHours = Math.max(0, Math.floor((Date.now() - new Date(job.date).getTime()) / 3600000));
  const posted = elapsedHours < 1 ? "Just now"
    : elapsedHours < 24 ? `${elapsedHours}h ago`
      : `${Math.floor(elapsedHours / 24)}d ago`;

  if (!company) {
    throw new Error(`Company ${job.companyId} was not found for job ${job.id}.`);
  }

  return {
    ...job,
    company: company.name,
    companyTagline: company.tagline || "",
    salary: `${compact(job.salaryMin)} – ${compact(job.salaryMax)}`,
    postedAt: job.date,
    posted
  };
});

const categoryCounts = initialJobs.reduce((counts, job) => {
  counts[job.category] = (counts[job.category] || 0) + 1;
  return counts;
}, {});
const featuredJobs = initialJobs.filter((job) => job.featured).slice(0, 3);
const recentJobs = [...initialJobs]
  .sort((a, b) => new Date(b.date) - new Date(a.date))
  .slice(0, 6);
const initialPageCount = Math.max(1, Math.ceil(initialJobs.length / 6));
const initialFocusAreas = focusAreas.map((area) => ({
  ...area,
  count: categoryCounts[area.slug] || 0
}));

export default defineConfig({
  base: "./",
  plugins: [ViteEjsPlugin({
    focusAreas: initialFocusAreas,
    initialJobs,
    initialCompanies,
    featuredJobs,
    recentJobs,
    initialPageCount,
    initialStats: {
      jobs: initialJobs.length,
      companies: initialCompanies.length,
      remotePercentage: initialJobs.length
        ? Math.round((initialJobs.filter((job) => (job.workModel || job.location).toLowerCase().includes("remote")).length / initialJobs.length) * 100)
        : 0
    }
  })],
  server: {
    port: 5173,
    open: true,
    fs: { deny: ["**/api/db.json"] }
  },
  preview: { port: 4173 },
  root: ".",
  build: {
    outDir: "dist",
    sourcemap: true,
    rollupOptions: {
      input: {
        index: "index.html",
        jobs: "jobs.html",
        "job-details": "job-details.html",
        apply: "apply.html",
        browse: "src/index.html"
      }
    }
  }
});