# Meat Marine: MSG91 OTP setup

On 12 December 2026, Airtel accepted the contact OTP but stopped the application
at PAN verification because a **Principal Entity profile already exists** for the
company. Airtel DLT Care was asked to
confirm the existing registration, recovery process and billing address correction.
No new application was submitted. MSG91 had no SendOTP templates or sender IDs.
Keep `OTP_PROVIDER=console` in development until the delivery test in step 4 succeeds.

## 1. Recover the existing DLT profile and confirm the entity ID

**Resume here.** Use the original operator account or follow the verified
operator's recovery instructions. Confirm the current status and retrieve the
[19-digit PE ID](https://msg91.com/en/help/dlt-registration-in-india/find-your-dlt-entity-pe-id)
from the dashboard. Neither the Airtel application reference nor a public
register's row number is a PE ID. Confirm the registered address, authorized
contact, and any existing headers and templates before making changes.
Avoid a duplicate registration or fee. Use the new application instructions
below only if the operator confirms that a fresh application is needed.

### If a new application is required

Use the company's **registered legal name** as the legal business name, matching
the company documents, and select the private limited company business type when
asked. **Meat Marine** is the customer-facing brand. Register as a
Principal Entity / Enterprise on one operator portal, such as
[Airtel DLT](https://www.airtel.in/business/commercial-communication/home) or
[Vi DLT](https://www.vilpower.in/). Check the portal's current fees before payment.

On [Airtel's registration page](https://www.airtel.in/business/commercial-communication/revamp/registration)
select **Enterprise**. After entering the company name and the authorized contact's
name, email and phone number, set and confirm the password in the browser. Select
**Verify with OTP** and follow the verification prompts.

In **Organization Details**, enter the company GSTIN and verify the company PAN.
Airtel requests all three pages of the GST certificate and a separate proof
of the billing address. Each upload accepts JPG, JPEG or PDF up to 5 MB.
Check the city Airtel fills from the PIN against the proof of address. If the
locked field differs, resolve the discrepancy with Airtel before submitting.

Prepare these company documents, following the portal's accepted formats:

- Company PAN card.
- Certificate of Incorporation as company registration proof.
- Accepted company address proof, such as the GST registration certificate.
- Letter of Authority on company letterhead. For Airtel, use **Download Forms →
  Authorization Letter** on the [help page](https://www.airtel.in/business/commercial-communication/help).
  Confirm the current registered office, the issuer and both designations. Complete
  the place, date, issuer signature, acceptance and attestation before upload.
- Authorized signatory's ID proof, matching the person named in the LOA.

Requirements can vary by operator. Upload documents directly to the operator
and keep copies and KYC numbers out of Git. See MSG91's
[document list](https://msg91.com/help/dlt-registration-in-india/step-by-step-guide-to-implement-dlt-in-sms/Required-Documents---DLT-Registration).

### Once the existing or new entity is active

Record the **DLT Entity / PE ID**. Register a sender header representing Meat
Marine if one is needed. `MEATMR` is a proposed brand header, subject to
availability and approval, and is distinct from the legal company name. If the
portal requests evidence linking the brand/header to the company, provide that
evidence directly in the portal. Then submit a **Service Implicit** content template:

```text
Your Meat Marine login OTP is {#var#}. It is valid for 5 minutes. Do not share it with anyone.
```

Save the approved **DLT Content Template ID** and exact approved text. If the
operator changes the wording, use that approved wording in MSG91 too.
MSG91 documents the [registration sequence](https://msg91.com/help/dlt-registration-in-india/step-by-step-guide-to-implement-dlt-in-sms)
and [content category](https://msg91.com/help/dlt-registration-in-india/get-approval-for-your-sms-content-on-dlt-platform).

## 2. Complete PE–TM chain binding

On the operator portal, link MSG91's telemarketer and complete approvals on both
sides. The current MSG91 guide lists **Walkover Web Solutions Pvt. Ltd**, TM ID
**1302157225275643280**, and its request form. Verify these details in the
[official chain-binding guide](https://msg91.com/help/dlt-registration-in-india/pe-tm-chain-binding-on-dlt)
when submitting. A pending chain is not complete.

## 3. Add the sender and OTP template in MSG91

In MSG91's **Add Sender ID** form choose **India**, enter the approved header and
DLT Entity/PE ID, and confirm PE–TM registration only after it is complete.

Open **OTP → SendOTP → Templates → Add Template**:

| Field | Value |
| --- | --- |
| Template Name | `Meat Marine Login OTP` |
| Sender ID | Your DLT-approved header |
| DLT Template ID | Approved DLT Content Template ID |
| OTP Content | Exact approved text, with the OTP variable replaced by `##OTP##` |

For the text above, enter:

```text
Your Meat Marine login OTP is ##OTP##. It is valid for 5 minutes. Do not share it with anyone.
```

After creation, copy the **MSG91 Template ID** into `MSG91_TEMPLATE_ID`. This is
different from the DLT Content Template ID. See the
[MSG91 template guide](https://msg91.com/help/sendotp/where-to-find-the-sendotp-api-how-to-get-template-id).
Use an existing appropriate Auth Key and any account-required IP allowlist for
the backend's outbound IP. Check the SMS balance in MSG91.

## 4. Configure and check the backend

Set the following in `backend/.env` on the API server. Keep the Auth Key on the
backend; the mobile app and admin website need only the API URL.

```ini
# Keep console until the provider test succeeds.
OTP_PROVIDER=console
MSG91_AUTH_KEY=your-existing-msg91-auth-key
MSG91_TEMPLATE_ID=your-msg91-otp-template-id
```

Run a local readiness check (does not contact MSG91 or send SMS):

```bash
cd backend
npm run msg91:check
```

After DLT and MSG91 approval, send **one real SMS** to a number you control:

```bash
npm run msg91:check -- --send --phone=YOUR_10_DIGIT_NUMBER
```

This test uses a random six-digit code and does not create a login session or
an app OTP record. Confirm receipt on the phone and delivery status in MSG91's
SendOTP logs. API acceptance alone does not prove delivery. The script does not
print keys, the phone number, or the code.

Then enable real OTP:

```ini
OTP_PROVIDER=msg91
ALLOW_CONSOLE_OTP=no
DEV_FIXED_OTP=
```

Production also requires strong auth secrets and Razorpay keys under this
project's existing startup rules. Use Razorpay test keys for staging and live
keys for launch. Review `TEST_LOGIN_PHONES`: listed customer numbers still bypass
SMS using `TEST_LOGIN_OTP`; remove ordinary customer test entries before launch.
Staff numbers never use that bypass.

Deploy the updated backend and admin build using your normal deployment process,
then restart the service on EC2. Codes requested before this update or a change
of provider need to be requested again. Existing sessions stay active.

```bash
sudo systemctl restart meat-marine-api
sudo systemctl status meat-marine-api --no-pager
curl --fail --silent https://YOUR_API_HOST/health
```

Health must report `"otp":"msg91"`. This confirms the selected provider and
database health, not SMS delivery.

## 5. Verify the complete login flow

1. Mobile: enter a real non-test number → Get OTP → receive SMS → enter six digits.
   A new customer should be asked for a name and then return to shopping.
2. Existing customer: log in again; confirm the account and session load.
3. Resend: wait 30 seconds, request a new code, and verify that only the newest
   code logs in. Each phone allows at most five successful sends per hour.
4. Verify that a used code, an expired code, and a code after five wrong attempts
   are rejected. Provider failures should show a retry message.
5. Admin: use a configured ADMIN or STORE_MANAGER phone; receive real SMS and
   log in. An ordinary customer number must not gain admin access.
6. Confirm session refresh and logout in the app. Check MSG91 logs for delivery
   issues and backend logs for generic provider failure status.

The backend generates and verifies the code and owns single use, attempt limits
and expiry. MSG91 delivers that same code. Resend issues a fresh code through
Send OTP; the app does not use MSG91's separate verify/resend endpoints or widget.
Provider length and expiry explicitly match the backend (six digits, five
minutes), per the [Send OTP API](https://docs.msg91.com/en/otp/sendotp).

## Automated checks

```bash
cd backend
npm run test:otp
npm run test:otp:integration
npm run typecheck
npm run typecheck:scripts
npm run build
```

Provider tests use simulated MSG91 responses. Integration tests use an isolated
local PostgreSQL schema and simulated delivery. They also start the API on a
temporary loopback port to check login, profile access, token refresh and logout.
No SMS is sent. A phone delivery test is still required after DLT approval.

Integration tests require a running local PostgreSQL server and permission to
create a schema. They use `DATABASE_URL`, or `OTP_TEST_DATABASE_URL` when supplied,
refuse remote database hosts, and drop only their newly generated test schema.
