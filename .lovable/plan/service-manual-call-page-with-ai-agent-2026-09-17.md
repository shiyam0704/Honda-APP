# Service — Manual call page with AI agent

A new "Manual call" tile in Service opens a single page where staff fill in everything about the customer and the vehicle, press one button, and the AI voice agent rings the customer, talks to them, and the appointment plus the call outcome are saved back into Service.

## The page

Path: Service > Manual call (`/c/<company>/service/call`).

Top of the page — **who to call**:
- Search and pick an existing service vehicle (fills customer name, mobile, dealer, branch, model, variant, colour, frame, registration, last service and next service due), or
- Switch to "New / walk-in customer" and type everything by hand.

Fields on the form:
- Customer name, mobile number
- Dealer and branch (branch list limited to the chosen dealer)
- Vehicle: model, variant, colour, registration number, frame number, last odometer
- Service: which service is due (First / Second / … / Regular), free or paid, preferred appointment date, preferred time slot, notes for the agent
- A live capacity line for that date and branch, same as the booking popup (slots used, slots left, over-plan warning)

Two buttons:
- **Call customer with AI agent** — places the call.
- **Book without calling** — saves the appointment straight away (existing behaviour).

## What happens on the call

1. Pressing the call button saves a call record and asks the calling service to dial the customer's mobile from the dealership number, handing the AI agent all the details above so it greets the customer by name, mentions the exact bike and service, and proposes the date.
2. The page shows the live state: Dialling → Ringing → In conversation → Finished, with the agent's transcript and summary once available.
3. When the call finishes, the page shows what the agent achieved and the staff member confirms with one press:
   - **Committed** → appointment is created for the agreed date/branch (capacity checked, reminder call planned three days before) and the outcome is written into the follow-up register.
   - Not interested / No answer / Reschedule → outcome plus remarks and next-action date saved to the follow-up register, no appointment.
4. Staff can edit the date/slot before confirming if the customer asked for a different day.

Everything is scoped by dealer and branch like the rest of Service, and the page is hidden from staff without service permission.

## What I need from you

To place real calls I need the account details added as app secrets (I will show a secure box to paste them):
- ElevenLabs — I will connect it through the ElevenLabs connector, and I need the **agent ID** of the voice agent you built.
- FreJun — API key/token and the **outbound number** to call from.

Until those are in place, the page still works end-to-end minus the dialling: it shows the AI-written call script and message for the staff member to use, and records the outcome and booking.

## Technical notes

- Route: `src/routes/c.$slug/service.call.tsx`, plus a tile in `service.index.tsx` and `"/service/call": "service.view"` in `ROUTE_PERMISSIONS`.
- New table `service_calls` (workspace-scoped, RLS by workspace membership, GRANTs for authenticated/service_role): service_vehicle_id (nullable for walk-ins), typed customer/vehicle/service snapshot, dealer_id, location_id, target_date, slot, provider call id, elevenlabs conversation id, status, transcript, summary, outcome, appointment_id, created_by.
- Server functions in `src/lib/service-call.functions.ts` (auth middleware):
  - `startServiceCall` — validates input, inserts the `service_calls` row, then POSTs to FreJun's outbound-call API with the ElevenLabs agent as the answering party and the call details as dynamic variables; stores the provider call id. Reads `FREJUN_API_KEY`, `FREJUN_FROM_NUMBER`, `ELEVENLABS_AGENT_ID`, `ELEVENLABS_API_KEY` inside the handler only.
  - `getServiceCall` — polls provider/ElevenLabs conversation status, transcript and summary, updates the row; the page polls this every few seconds while the call is live.
  - Exact FreJun endpoint and payload confirmed from their API docs before coding; ElevenLabs conversation detail read from `https://api.elevenlabs.io/v1/convai/conversations/{id}` with the connector key.
- Booking reuses the existing insert logic from `BookAppointmentDialog` (appointment + three-day follow-up) extracted into a shared helper so the call page and the dialog stay identical, including capacity checks via `capacityFor`.
- Missing credentials are handled gracefully: the call button explains what is not configured yet and the page falls back to the existing `draftServiceMessage` script generator.
- Verify with a typecheck and by loading `/c/honda/service/call`.
