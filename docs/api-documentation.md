# API (all under /api, JSON, `{ data, meta? }` or `{ error, details? }`)

| Method | Path | Roles | Notes |
|---|---|---|---|
| POST | /auth/login, /auth/refresh, /auth/logout | public | cookies set by server. There is no public registration. |
| GET | /auth/me | any | |
| POST | /auth/change-password | any | revokes other sessions |
| GET | /dashboard | any | shape depends on role |
| GET/POST | /properties | Owner, Manager (POST: Owner) | |
| GET/POST | /rooms?propertyId= | Owner, Manager (POST: Owner) | POST creates beds |
| GET | /beds?propertyId=&status= | Owner, Manager | |
| PATCH | /beds/:id/status | Owner, Manager | not for occupied beds |
| GET/POST | /tenants | Owner, Manager | search `q`, `status`, `page` |
| POST | /tenants/:id/transfer, /tenants/:id/checkout | Owner, Manager | |
| GET | /rent/invoices | Owner, Manager, Tenant | tenant sees own only |
| POST | /rent/invoices/generate | Owner, Manager | `{period:"YYYY-MM"}` |
| POST | /rent/payments | Owner, Manager | amounts in paise |
| GET/POST/PATCH | /admin/owners | Super Admin | the only way to create owners; suspend / reactivate |

## Added modules
| Path | Roles | Notes |
|---|---|---|
| /electricity/meters, /readings, /bills, /bills/payments, /usage, /readings/:id/photo | Owner, Manager (bills: Tenant own) | corrections: Owner only |
| /deposits, /deposits/mine | Owner, Manager / Tenant | append-only |
| /complaints, /visitors, /leave | all roles (scoped) | tenant creates, staff decides |
| /food/menu, /food/bookings | all roles | plan feature `food` |
| /staff, /expenses | Owner, Manager | |
| /documents/tenant/:id, /documents/file/:id | Owner, Manager, Tenant (own) | plan feature `kyc`; base64 JSON upload, 5 MB, JPG/PNG/PDF |
| /bookings | Owner, Manager | enquiries from the public site |
| /public/properties, /public/bookings | public | rate limited |
| /subscriptions/plans, /me, /checkout, /verify, /webhook, /downgrade-free | see code | webhook is signature-verified |
| /notifications, /preferences, /logs | all roles | |
| /reports/:type?format=csv\|xlsx\|json | Owner, Manager | plan feature `exports` |
| /pdf/invoice/:id, /pdf/receipt/:paymentId, /pdf/electricity/:billId | Owner, Manager, Tenant (own) | |
| /admin/plans, /admin/stats, /admin/audit-logs, /admin/owners/:id/subscription | Super Admin | |
| /integrations | public | which providers are configured |

## Added in the latest version
| Path | Roles | Notes |
|---|---|---|
| POST /auth/forgot, /auth/reset | public | reset links valid 1 hour, single use |
| GET/POST/PATCH/DELETE /managers, POST /managers/:id/reset-password | Owner | choose properties and feature permissions |
| /attachments/:kind/:entityId, /attachments/file/:id | see code | kinds: property, complaint, expense |
| GET /public/photos/:id | public | only photos of listed properties |
| PATCH/DELETE /properties/:id | Owner | soft delete |
| PUT/DELETE /rooms/:id | Owner | resize adds or removes free beds |
| PATCH /tenants/:id | Owner, Manager | |
| PATCH/DELETE /electricity/meters/:id | Owner, Manager | delete only without readings |
| POST /rent/invoices/generate-mess | Owner, Manager | booked meals x price per meal |
| POST /rent/invoices/:id/adjustments, /cancel | Owner, Manager | late fee, discount, cancel (no payments) |
| POST /visitors/scan, DELETE /visitors/:id | Owner, Manager (delete: Tenant too) | QR pass code |
| POST/GET /food/feedback, DELETE /food/menu | Tenant / staff | |
| GET /staff/attendance, /staff/attendance/summary, PUT /staff/:id/attendance, PUT/DELETE /staff/:id | Owner, Manager | |
| PUT/DELETE /expenses/:id, PUT/DELETE /complaints/:id/mine, DELETE /leave/:id | staff / Tenant | audited |

Manager permission keys: tenants, rent, electricity, deposits, complaints, visitors, leave, food, staff, expenses, bookings, reports. A manager without a key gets 403 on that feature's endpoints.
