# API (all under /api, JSON, `{ data, meta? }` or `{ error, details? }`)

| Method | Path | Roles | Notes |
|---|---|---|---|
| POST | /auth/login, /auth/register, /auth/refresh, /auth/logout | public | cookies set by server |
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
| GET/POST/PATCH | /admin/owners | Super Admin | approve / suspend |
