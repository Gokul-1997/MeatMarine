# Deploy the Meat Marine API on AWS EC2

This guide puts the backend (API + PostgreSQL database) on one AWS EC2 server.
One script does the installation: Node.js, PostgreSQL, the database tables, the product
catalog, nginx, a free HTTPS certificate, the firewall and daily backups.

**Time:** about 30 minutes. **You need:** an AWS account, this GitHub repo, and
(recommended) a domain name such as `meatmarine.in`.

> The mobile app needs **HTTPS** to talk to the server once it is on the Play Store,
> and HTTPS needs a domain name. You can start with only the server IP and add the domain later.

---

## Step 1 – Create the server

AWS Console → **EC2** → **Launch instance**:

| Setting | Choose |
|---|---|
| Region (top right) | **Asia Pacific (Mumbai) ap-south-1**, closest to Chennai |
| Name | `meat-marine-api` |
| Image (AMI) | **Ubuntu Server 24.04 LTS**, 64-bit (x86) |
| Instance type | **t3.small** (2 GB RAM). `t3.micro` also works but builds slowly |
| Key pair | **Create new key pair** → download the `.pem` file and keep it safe |
| Network settings → Edit | Allow **SSH** from **My IP** · Allow **HTTPS** from the internet · Allow **HTTP** from the internet |
| Storage | **30 GB gp3** |

Click **Launch instance**.

Give the server a fixed IP address: **EC2 → Elastic IPs → Allocate Elastic IP address →
Allocate**, then **Actions → Associate Elastic IP address →** choose your instance → **Associate**.
Use this Elastic IP everywhere below.

## Step 2 – Point your domain to the server (if you have a domain)

At your domain company (GoDaddy, Hostinger, BigRock, Cloudflare…) open **DNS** and add:

| Type | Name | Value | TTL |
|---|---|---|---|
| A | `api` | your Elastic IP | lowest available |

Your API address will be `https://api.yourdomain.com`.
On Cloudflare, keep the cloud **grey (DNS only)** while the certificate is created.

## Step 3 – Connect to the server

On your Mac, in Terminal:

```bash
chmod 400 ~/Downloads/meat-marine.pem
ssh -i ~/Downloads/meat-marine.pem ubuntu@YOUR_ELASTIC_IP
```

## Step 4 – Download the code from GitHub

Give the server **read-only** access to the private repo with a *deploy key*:

```bash
ssh-keygen -t ed25519 -N "" -f ~/.ssh/id_ed25519 -C meatmarine-server
cat ~/.ssh/id_ed25519.pub
```

Copy the line that starts with `ssh-ed25519`. On GitHub open the **MeatMarine** repo →
**Settings → Deploy keys → Add deploy key** → title `EC2 server` → paste →
leave *Allow write access* **unticked** → **Add key**. Then, on the server:

```bash
ssh -o StrictHostKeyChecking=accept-new -T git@github.com   # should say "successfully authenticated"
git clone -b Gokul git@github.com:Gokul-1997/MeatMarine.git
cd MeatMarine
```

(If the repo is public you can skip the deploy key:
`git clone -b Gokul https://github.com/Gokul-1997/MeatMarine.git`.)

## Step 5 – Run the setup script

```bash
sudo bash deploy/ec2-setup.sh
```

It asks a few questions first. Press **Enter** to skip anything you don't have yet.

| Question | What to enter |
|---|---|
| API domain | `api.yourdomain.com`, or Enter to use the IP for now |
| Email | for HTTPS certificate notices |
| Owner's mobile number | **your** number: this becomes the admin login |
| Razorpay Key ID / Secret | test keys (see *Payments* below), or Enter to add later |
| MSG91 Auth Key / Template ID | see *OTP* below, or Enter to add later |
| Store details | shop name, address, Google Maps latitude/longitude, phone, delivery pincodes, radius |

Then it works on its own for 5–10 minutes:

1. Installs updates, Node.js 22, PostgreSQL, nginx, certbot and the firewall
2. Creates the database user with a random password, and writes `backend/.env` with new secret keys
3. Creates all database tables (`prisma migrate deploy`)
4. First run only: loads the catalog (34 products, categories, delivery slots, coupons) and your admin account
5. Starts the API as a service: it restarts by itself if it crashes or the server reboots
6. Sets up nginx, the HTTPS certificate (auto-renews), the firewall and a daily database backup

At the end it prints your API address. Running the script again is safe: it keeps your data and `backend/.env`.

## Step 6 – Check that it works

1. Open `https://api.yourdomain.com/health` (or `http://YOUR_ELASTIC_IP/health`) in a browser.
   You should see `{"ok":true,...}`.
2. Connect the app: on your Mac create `mobile/.env` with
   `EXPO_PUBLIC_API_URL=https://api.yourdomain.com`, then restart `npx expo start`.
3. Log in. Until SMS is set up the server is in **test mode**: OTPs are not sent by SMS, they are
   written to the server log. Watch them with:

   ```bash
   sudo journalctl -u meat-marine-api -f | grep OTP
   ```

   Customers cannot log in during test mode, so the live server is safe to test on.

---

## OTP (SMS login): what to do

In India every business SMS must be registered on **DLT** (a TRAI rule), so this takes a few days.
The code already supports **MSG91**.

1. **Register your business on one DLT portal**, for example Jio TrueConnect, Airtel DLT, Vi (Vodafone Idea) or BSNL.
   You need business documents (PAN, GST certificate or other business proof, authorised person's ID).
2. On the DLT portal register:
   - a **Header** (sender name, 6 letters, e.g. `MEATMR`)
   - an **OTP content template** (category *Service Implicit*), for example:
     `Your Meat Marine login OTP is {#var#}. It is valid for 10 minutes. Do not share it with anyone.`
3. **Create an MSG91 account** (msg91.com), add your DLT Entity ID and Header, and create an **OTP template** with the same text and its DLT template ID.
   In MSG91 the code goes where you write `##OTP##`.
   Copy the **Template ID** and your **Auth Key**.
4. On the server, open the settings file: `nano ~/MeatMarine/backend/.env`. Change these lines:

   ```ini
   OTP_PROVIDER=msg91
   ALLOW_CONSOLE_OTP=no
   MSG91_AUTH_KEY=your-auth-key
   MSG91_TEMPLATE_ID=your-template-id
   ```

   Save (Ctrl+O, Enter, Ctrl+X) and restart: `sudo systemctl restart meat-marine-api`.
   `/health` now shows `"otp":"msg91"`. Log in with your own phone to test.

> Once real SMS OTP is on, the server **requires Razorpay keys**. It will not start with simulated
> payments, so customers can never place "paid" orders without paying.

## Payments (Razorpay): what to do

1. **Sign up** at razorpay.com. Test Mode works immediately, before KYC.
2. **Test keys:** Dashboard → Account & Settings → **API Keys** → generate a key.
   Copy the **Key ID** (`rzp_test_…`) and **Key Secret**.
3. **Webhook** (Dashboard → Webhooks → Add new webhook). It confirms payments even if the customer closes the app:
   - URL: `https://api.yourdomain.com/api/v1/payments/webhook`
   - Secret: copy it from the server with `sudo grep RAZORPAY_WEBHOOK_SECRET ~/MeatMarine/backend/.env`
   - Events: `payment.captured` and `order.paid`
4. Put the keys in `backend/.env` (`RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`) and restart.
   `/health` now shows `"paymentsMocked":false`.
5. **Test** an order in the app with Razorpay's test cards or test UPI (see "Test card details" in the Razorpay docs).
6. **Go live:** finish the activation form in the dashboard (business details, PAN, bank account, KYC).
   After approval, switch to **Live Mode** and generate **live keys** (`rzp_live_…`). Replace them in `.env`,
   **add the same webhook again in Live Mode** (test and live webhooks are separate), and restart.

---

## Everyday commands (on the server)

| Task | Command |
|---|---|
| Install the latest code after you push to GitHub | `cd ~/MeatMarine && bash deploy/update.sh` |
| Live logs | `sudo journalctl -u meat-marine-api -f` |
| Restart the API | `sudo systemctl restart meat-marine-api` |
| Change settings | `nano ~/MeatMarine/backend/.env`, then restart |
| Change store name / location / pincodes / hours | edit the `STORE_*` lines in `.env`, then `cd ~/MeatMarine/backend && npm run store:sync` |
| Backups | daily in `/var/backups/meat-marine` (last 14 days) |
| Restore a backup | `sudo -u postgres pg_restore --clean -d meat_marine /var/backups/meat-marine/FILE.dump` |

Backups are on the same disk as the server. Also turn on **EBS snapshots**
(EC2 → Lifecycle Manager → create a daily snapshot policy) so you can recover if the server itself is lost.

## Go-live checklist

- [ ] Domain + HTTPS work (`https://api.yourdomain.com/health`)
- [ ] MSG91 SMS OTP on (`OTP_PROVIDER=msg91`, `ALLOW_CONSOLE_OTP=no`)
- [ ] Razorpay **live** keys and **live** webhook
- [ ] Real store location, pincodes, phone and hours (`npm run store:sync`)
- [ ] Prices, products and banner texts checked. Demo texts such as "Kasimedu harbour" are placeholders.
- [ ] Customer-care numbers in `mobile/.env` (`EXPO_PUBLIC_SUPPORT_PHONE`, `EXPO_PUBLIC_SUPPORT_WHATSAPP`)
- [ ] EBS snapshots turned on
- [ ] Mobile app built for the Play Store with `EXPO_PUBLIC_API_URL` = your HTTPS address

## Cost (approximate)

t3.small + 30 GB disk + Elastic IP in Mumbai comes to roughly **US$20–25 per month**.
Check the AWS Pricing Calculator for the exact figure. SMS (MSG91) and payment fees (Razorpay) are charged per use.
