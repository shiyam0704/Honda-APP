# Service App Spec — split Customer and Feedback out of the Service menu

## What changes

The Service menu currently holds all seven screens. It splits into three top-level menus so customers, workshop work and customer feedback each have their own place.

```text
Dashboard
My Dashboard
Upload
  └─ Service customers
Customer                (new menu)
  ├─ Customers & vehicles
  └─ Due list
Service
  ├─ Appointments (day plan)
  ├─ Manual call
  └─ Follow-up calls
Feedback                (new menu)
  ├─ Complaints
  └─ Feedback calls
Employees
Settings
```

- Each new menu opens its own tile landing page, same card style and permission filtering as the others.
- Screen content, fields and business rules stay exactly as written today — only the menu grouping, page addresses and permission gates move.

## Document edits

The spec is saved as a new version, `service-app-spec_v3.md`, so v2 stays as it is. Inside it:

1. **Title and intro** — version becomes v3.
2. **§1 Purpose and scope** — the flow line names the three menus (customer records & due list, appointments and calls, complaints & feedback).
3. **§2 Main menu** — menu tree replaced with the structure above; the "seven sub-menus on one page" rule becomes "three landing pages: Customer (2 tiles), Service (3 tiles), Feedback (2 tiles)".
4. **§6 Roles and permissions** — the permission table is regrouped into Customer, Service and Feedback blocks (keys listed below).
5. **§8 Screens** — split into three blocks: **Customer screens** (customers & vehicles, due list), **Service screens** (appointments, follow-up calls, manual call with AI draft), **Feedback screens** (complaints, feedback calls). Descriptions move unchanged.
6. **§12 Build order** — customer records/upload and due list come before appointments and calls; complaints and feedback calls move after them.
7. Sections 3–5, 7, 9, 10, 11 (theme, company settings, locations, service settings, rules, Excel upload, data tables) are carried over unchanged.

## Technical details

Page addresses (workspace prefix `/c/<slug>`):

| Menu | Landing | Sub-pages |
|---|---|---|
| Customer | `/customers` | `/customers/vehicles`, `/customers/due` |
| Service | `/service` | `/service/appointments`, `/service/call`, `/service/followups` |
| Feedback | `/feedback` | `/feedback/complaints`, `/feedback/calls` |

Permission switches (stored in `role_permissions`, one row per workspace/role/key):

| Key | Label | Gates |
|---|---|---|
| `customers.view` | View customers | Customer menu + both sub-pages |
| `customers.manage` | Manage customers | Create/edit customer & vehicle records (was `service.manage`) |
| `service.view` | View service | Service menu + its three sub-pages |
| `service.appointments.manage` | Manage appointments | unchanged |
| `service.followups.manage` | Manage follow-up calls | unchanged |
| `feedback.view` | View feedback | Feedback menu + both sub-pages |
| `feedback.complaints.manage` | Manage complaints | was `service.complaints.manage` |
| `feedback.calls.manage` | Manage feedback calls | was `service.feedback.manage` |

The underlying tables keep their current names (`service_vehicles`, `service_complaints`, `service_feedback`, …) — only menu grouping and permission keys move, so no data model change.

## Deliverable

`service-app-spec_v3.md` in Files, presented as a card. Tell me if you would rather have the new menu names, page addresses or permission keys worded differently.
