# Reset Password

Use the `chpasswd` command to reset the Komari admin password.

## TLDR

```bash
./komari chpasswd -p <password>
```

Command help:

```text
Force change password

Usage:
  Komari chpasswd [flags]

Examples:
komari chpasswd -p <password>

Flags:
  -h, --help              help for chpasswd
  -p, --password string   New password

Global Flags:
  -d, --database string   SQLite database file path (default "./data/komari.db")
  -t, --db-type string    Database type (sqlite) (default "sqlite")
```

## Before You Start

- Make sure you have the Komari executable:
  - `komari.exe` on Windows;
  - `komari` on Linux/macOS.
- The same directory must contain a `data` folder with `komari.db` inside it (the database that stores the password).

## Open a Terminal and Change to That Directory

- **Windows (PowerShell)**
  ```powershell
  cd C:\komari
  ```

- **Linux/macOS**
  ```bash
  cd ~/komari
  ```

## Binary Deployment

Run the command from the directory that contains the Komari executable and the `data` directory.

Windows:

```powershell
.\komari.exe chpasswd -p MySecurePass123
```

Linux and macOS:

```bash
./komari chpasswd -p MySecurePass123
```

If the database is not at the default path, pass `-d`:

```bash
./komari chpasswd -p MySecurePass123 -d /path/to/data/komari.db
```

## Docker Deployment

First, confirm the container is running:

```bash
docker ps
```

Then run the reset command inside the container:

```bash
docker exec komari /app/komari chpasswd -p MySecurePass123
```

If needed, specify the database path:

```bash
docker exec komari /app/komari chpasswd -p MySecurePass123 -d /app/data/komari.db
```

## Verify

The command prints `Changing password for user: <username>` and `Password changed successfully, new password: <password>`, then prompts you to restart the server. Restart Komari to apply the change:

- Binary deployment: restart the `komari server` process or the corresponding systemd service.
- Docker deployment:

```bash
docker restart komari
```

Then open Komari in a browser (for example `http://localhost:25774` or your server's IP) and sign in with the username shown in the command output (chosen during initial `/install` setup) and the new password to verify the change.

Back up the `data` directory before modifying the database.

## Tips

- **Security**: use a strong password that includes letters, numbers, and symbols.
- **Back up your data**: resetting the password modifies `data/komari.db`, so back up the `data` folder before making changes.
- **Troubleshooting**: if something goes wrong, check your current directory, the command syntax, or the Docker container name, and check the logs if needed (`docker logs komari` for Docker).

## Still Having Problems?

- **How do I check the logs?**
  - Binary deployment: watch the terminal output when Komari starts.
  - Docker: use `docker logs komari`.
- **Still stuck?**
  - Copy the error message from your terminal and ask [here](https://github.com/komari-monitor/komari/issues/new?template=general_issue.md).
