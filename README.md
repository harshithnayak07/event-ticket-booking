# Event Ticket Booking System

## Create an admin account

From `backend/`, activate the backend virtual environment. Configure `DATABASE_URL` for the intended application database and set `JWT_SECRET_KEY` in the environment or in `backend/.env`. Apply the Alembic migrations before provisioning an account.

Run the command in an interactive terminal with authorized database access:

```sh
python -m app.scripts.create_admin
```

Enter the admin's name, email, and a strong, unique password when prompted. Password entry is hidden. The command takes no arguments and exits if hidden input is unavailable. An existing email causes the command to exit without changing the account or its role.

After creation, sign in through the normal login endpoint. Public registration creates customer accounts only.
