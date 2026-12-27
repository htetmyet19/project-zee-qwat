# Parent payments: what the Parents portal needs from Finance

**Status: a proposal.** Nothing here is agreed until Sai Leang Han (Finance) accepts it for Finance PR 2. Names and rules may still change.

- From: Aent Htoo Kae (Parents). For: Sai Leang Han (Finance).
- Checked against `main`, commit `c1e9e52` (27 December 2026).

## 1. Exists in `main` now

| What | Where |
|---|---|
| `MoneyAccount`: `name_en`, `name_my`, `kind` (`cash`, `bank`, `wallet`), `number`, `qr`, `is_active` | `backend/apps/finance/models.py` |
| `EvidenceField`: JPG, PNG or PDF, up to 5 MB, content checked, random file name | `backend/apps/finance/serializers.py` |
| `ledger.lock()`, to lock a row during a change | `backend/apps/finance/ledger.py` |
| Errors in both languages: `{"message": {"en", "my"}, "fields": {...}}` | `backend/apps/finance/errors.py` |

**Not in `main` yet:** bills, payments, receipts, payment statuses, guardian records and any API that a parent can call. `docs/finance.md` says bills and payments wait for the academic setup of the Admin module, and `my-children/` for its guardian records.

**What the Parents portal does until then:** the form in `frontend/app/parents` works with sample data. Payments stay in the memory of the web server and never reach Finance. A production build hides all of it and refuses payments, unless it is built with `NEXT_PUBLIC_PARENTS_SAMPLE_DATA=1`. Use that only for the demo, never on a real deployment.

Everything below is **requested for Finance PR 2**.

## 2. How it should work

1. The parent sends the money with a bank or wallet app.
2. The parent fills in the form. Finance saves it as `pending`. The balance does not change.
3. Finance checks it, then confirms or rejects it. A parent can never do that.

| Status | Meaning | Parents see |
|---|---|---|
| `pending` | Finance has not checked it | Waiting for Finance to check |
| `posted` | Confirmed: the balance changes and there is a receipt | Confirmed |
| `rejected` | Not accepted, with a reason. The parent can submit again | Rejected |
| `reversed` | Confirmed first, cancelled later | Cancelled |

## 3. Requested fields

| Model | Field | Rule |
|---|---|---|
| `MoneyAccount` | `account_name` | The name on the account, so parents can check whom they pay. Empty for cash |
| Payment (new) | `student`, `account`, `date`, `amount`, `reference`, `evidence` | See API 3 |
| Payment (new) | `payer_name` | Text, 120. The payer is often not the parent who signed in |
| Payment (new) | `payer_phone` | Text, 20. `09` and 7 to 9 digits. Also accept `+959`, spaces and dashes, but always save `09123456789` |
| Payment (new) | `payer_note` | Text, 250, optional. The parent's own note |
| Payment (new) | `note` | Finance's reason for rejecting or reversing. Never overwrite `payer_note` with it |
| Payment (new) | `request_key` | A UUID, new for each form. See rule 1 |
| Payment (new) | `requested` | The invoice to pay and its amount. The form sends exactly one |

For payments that a cashier records, `payer_name`, `payer_phone` and `request_key` can be empty.

## 4. Requested rules

The server must check all of these. The checks in the browser can be skipped by anyone.

1. **`request_key`: one form makes one payment.** The same parent sends the same key with the same details again (a double click, a repeated request): return the first payment. Any detail is different, or another person sends the key: answer 409 and show nothing about the first payment.
2. **Reference numbers are unique per school and account.** Compare them without capital letters and without spaces around them. Only `pending` and `posted` payments count, so a rejected or reversed reference can be used again. Another school may have the same reference. Please also add a database constraint, for example `UniqueConstraint(Lower("reference"), "account", condition=...)`: an account belongs to one school, so this is per school too. If the database refuses a payment, answer "already used", not error 500.
3. **The waiting amount is counted per invoice, not per parent.** The most a parent can pay is:

   ```
   remaining amount of the invoice - all pending payments for that invoice
   ```

   Count the pending payments of everyone: the other parent, and the cashier. The sample version counts per parent, because all demo parents share the same sample children and would use up each other's amounts.
4. **The transfer date is today or up to 90 days ago.** 90 days ago is still allowed, 91 is not. Older transfers go to the school office.
5. **The server must check the proof file.** It is required: one JPG, PNG or PDF, up to 5 MB, with the content checked, as `EvidenceField` does. Today only the browser checks it, and the file never leaves the parent's device.
6. **Checks and saving belong together.** Check the amount, the reference and the `request_key`, then save, in one transaction with the invoice locked. Otherwise two payments sent at the same moment can both pass.
7. **The parent comes from the login, never from the request.** On every request, check that the child is linked to this parent, and that the invoice belongs to this child and this school.

## 5. Requested APIs

All start with `/api/finance/`, end with `/` and need a signed-in user with the role `parent`. The staff APIs stay closed to parents.

### API 1. Accounts to pay to

`GET parent-accounts/`: the active accounts of the parent's own school. Never send the ledger account or its balance.

```json
[
  {
    "id": 2,
    "name_en": "Demo Bank",
    "name_my": "နမူနာ ဘဏ်",
    "kind": "bank",
    "number": "0000 0000 0000 0000",
    "account_name": "Demo Private School"
  }
]
```

For `cash` the form only says "Pay at the school office". It does not show QR codes yet; `files/qr/<id>/` is for Finance users only.

### API 2. A child's submitted payments

`GET my-children/<student id>/payments/`: only what this parent submitted for this child, newest first, in all four statuses.

```json
[
  {
    "id": 81,
    "student": 12,
    "account": 2,
    "date": "2026-12-29",
    "amount": "200000.00",
    "reference": "DEMO-1001",
    "payer_name": "U Tun Tun",
    "payer_phone": "09123456789",
    "payer_note": "",
    "requested": [{ "invoice": 45, "amount": "200000.00" }],
    "status": "pending",
    "note": "",
    "receipt": null
  }
]
```

- `receipt` is filled in only for `posted`: `{ "id": 81, "number": "REC-2026-0846" }`.
- Don't send who checked it, or the address of the proof file.

### API 3. Submit a payment

`POST my-children/<student id>/payments/` as `multipart/form-data`, with the CSRF token.

| Field | Required | Rule |
|---|---|---|
| `account` | Yes | An active `bank` or `wallet` account of this school. Refuse `cash` |
| `amount` | Yes | Whole kyat, 1 or more, and rule 3 |
| `date` | Yes | `YYYY-MM-DD`, and rule 4 |
| `reference` | Yes | 1 to 80 characters, and rule 2 |
| `payer_name` | Yes | 1 to 120 characters |
| `payer_phone` | Yes | See part 3 |
| `payer_note` | No | Up to 250 characters |
| `evidence` | Yes | Rule 5 |
| `request_key` | Yes | Rule 1 |
| `requested` | Yes | A list with one invoice. Its amount equals `amount` |

Ignore `student`, `status`, `note` and `created_by` if they are sent. Answer 201 with the new payment (as in API 2), or 200 with the first one when the request is repeated.

### API 4. The child's bills and receipts

`GET my-children/`: `docs/finance.md` already plans it. The Parents portal needs:

- for each invoice: `id`, number, title in both languages (such as "Term 2 tuition"), due date, amount, paid, remaining, and the waiting amount from rule 3;
- for each receipt: `id`, number, date, account name, amount, and the invoice it paid.

## 6. Requested errors

Use the form that `errors.py` already gives.

| When | Code | Where |
|---|---|---|
| Not signed in | 401 | `message` |
| Signed in, but not a parent | 403 | `message` |
| The child or invoice isn't linked to this parent, or doesn't exist | 404, the same for both | `message` |
| A field is wrong or missing | 400 | `fields` |
| More than can still be paid | 400 | `fields.amount`, with the most they can pay now |
| Reference already used | 400 | `fields.reference`. Never say whose payment it was |
| Nothing is left to pay | 400 | `message` |
| `request_key` was used for something else | 409 | `message` |

## 7. Privacy

- Never ask for or save a PIN, OTP, password or card number.
- Proof files stay private: only Finance users of the same school can open them.
- Don't write names, phone numbers, references or proof files in the server logs.
- Limit how many payments one parent can send, for example 10 in a minute.

## 8. Tests we suggest

- [ ] A new payment is `pending`, the balance is the same and there is no receipt.
- [ ] The same request twice makes one payment. Another parent with the same `request_key` gets 409.
- [ ] Two payments at the same moment that don't both fit: one passes.
- [ ] Two parents of one child: the pending payment of one lowers what the other can pay.
- [ ] `TX1` and `tx1` for the same account: one passes. In two schools: both pass.
- [ ] A rejected reference can be used again, and `payer_note` is still there after the rejection.
- [ ] 90 days ago passes, 91 days ago and tomorrow don't.
- [ ] No proof file, or a program renamed to `.jpg`, is refused.
- [ ] Another family's child or invoice gives 404.

## 9. To decide with Sai

- [ ] Are the names in parts 3 and 5 right for Finance PR 2?
- [ ] `ledger.check_date()` refuses a date in a closed month. Which date does Finance post when a parent's transfer date is within 90 days, but that month is closed?
- [ ] Should parents see the QR codes?

When the APIs are in `main`, the Parents portal replaces the sample data in `frontend/app/parents/_lib/payments.ts` and `data.ts`, and the form sends the proof file.
