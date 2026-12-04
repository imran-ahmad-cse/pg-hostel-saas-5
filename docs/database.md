# Database

```mermaid
erDiagram
  User ||--o{ Property : owns
  User ||--o{ PropertyMember : "manager of"
  Property ||--o{ PropertyMember : has
  Property ||--o{ Room : has
  Room ||--o{ Bed : has
  Property ||--o{ Tenant : houses
  Bed ||--o| Tenant : "currently holds"
  Tenant ||--o{ BedAllocation : history
  Bed ||--o{ BedAllocation : history
  User ||--o| Tenant : "portal login"
  Tenant ||--o{ Invoice : billed
  Invoice ||--o{ Payment : "paid by"
  User ||--o{ RefreshToken : sessions
```

Key constraints: `Invoice(tenantId, period)` unique; `Tenant.bedId` unique; `Room(propertyId, number)` unique; `Bed(roomId, label)` unique.
Remaining tables from the master prompt are added in later phases.

## Added tables
Meter, MeterReading (unique meter+period), ElectricityBill (unique reading+tenant), BillPayment, DepositTransaction, Staff, Complaint, Visitor, LeaveRequest, FoodMenu (unique property+day+meal), MealBooking (unique tenant+date+meal), Expense, TenantDocument, Booking, Notification, NotificationLog, SubscriptionPlan, Subscription, SubscriptionPayment (unique gateway order and payment ids).
Money is integer paise. Deposit, rent payment and bill payment rows are never updated or deleted.

## Latest additions
InvoiceAdjustment (late fees and discounts; Invoice.amountPaise is the current payable total), Invoice.kind (RENT or MESS; unique per tenant, period and kind), Visitor.qrCode, MealFeedback, StaffAttendance (unique staff and date), Attachment (property photos, complaint attachments, expense receipts), PasswordReset (hashed token, 1 hour, single use), User.permissions (manager feature keys), Property.lateFeeFlatPaise and messRatePaise.
Database: MySQL. Long text columns use `@db.Text`. Simultaneous payments, refunds and checkouts take a row lock (`SELECT ... FOR UPDATE`) so balances cannot be overspent.
