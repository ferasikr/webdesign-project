## Preview

https://ferasikr.github.io/webdesign-project/

## Repository

https://github.com/ferasikr/webdesign-project

## Local development

Install dependencies with `npm install`, then run `npm run dev:vite`. This starts Vite at `http://localhost:5173` and the local json-server at `http://localhost:5174`.

The job board loads vacancies from `/t9_jobs` and company names from `/t9_companies` in `api/db.json`.

## Privacy note

Only allowlisted job and company fields are embedded as initial data on public pages. An inline renderer selects the requested job and fills Job Details or Apply during HTML parsing, before the external UI module runs; json-server is queried afterward and applications are still submitted through the API. Rebuild after changing job or company data so the published snapshot stays current. Vite blocks direct static access to `api/db.json`, and the production build does not include that file or application records. The local json-server is unauthenticated and intended for demo data only; do not put real applicant information in it or expose it publicly.

## Implemented functionality

- Search by role, skills, company and location on form submit or Enter; work-model, employment, experience, salary and category filters can be combined independently.
- Employment is optional: selecting neither Full-time nor Contract includes both employment types; category and homepage totals are computed from the API data.
- Most-recent, highest-salary and lowest-salary sorting.
- URL-synchronized filter, search and pagination state.
- Job list pagination, loading, success, empty and error states.
- Axios service classes for jobs, companies and applications with in-memory caching and cache invalidation after mutations.
- Job detail and application pages populated immediately from allowlisted public data, with background API checks.
- Application validation, inline status messages, `POST /t9_applications`, and a LocalStorage copy that excludes CV file data.
- Saved-job bookmarks with LocalStorage state and API persistence.
- Hash routes at `/src/index.html#/list` and `/src/index.html#/item/1`, including browser back/forward support.

## Project structure

- `index.html`, `jobs.html`, `job-details.html`, `apply.html` - main site pages.
- `src/index.html` - integrated Launchpad browse page for hash routes.
- `src/js/main.js` - shared UI state and page behavior.
- `src/js/api/` - Axios HTTP client, endpoints and reusable item service.
- `src/js/core/` - store and hash-router utilities.
- `src/scss/` - existing responsive Sass design.
- `api/db.json` - local REST data.
- `api/routes.json` - topic-prefixed API routes.
- Dependencies: Axios for HTTP requests and Day.js for date utilities; Vite/Webpack and Sass are development/build tools.

The job-board dataset currently contains 47 distinct vacancies. Every listing includes a role-specific full description, responsibilities, requirements, benefits and nice-to-have qualifications.

## Installation

```powershell
npm install
```

## Run locally

Start both Vite and the API:

```powershell
npm run dev:vite
```

The site is available at `http://localhost:5173`; the API is at `http://localhost:5174`.

To run the servers separately:

```powershell
npx vite
npx json-server --watch api/db.json --routes api/routes.json --port 5174
```

## API routes

- `GET /t9_jobs`
- `GET /t9_jobs/:id`
- `PATCH /t9_jobs/:id`
- `GET /t9_companies`
- `GET /t9_applications`
- `POST /t9_applications`

JSON Server also supports `q`, `_page`, `_limit`, `_sort`, `_order` and field filters.
