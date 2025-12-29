# How to Access PlayZone on Mobile

## Quick Steps

1. **Find Your Computer's IP Address** (if different from 100.64.18.19)
   - Windows: Open Command Prompt and run `ipconfig`
   - Look for "IPv4 Address" under your active network adapter
   - Example: `192.168.1.100` or `100.64.18.19`

2. **Update IP Address in Code** (if needed)
   - Open `frontend/index.html`
   - Find line with `const serverIP = '100.64.18.19';`
   - Replace `100.64.18.19` with your actual IP address

3. **Ensure Both Devices Are on Same Network**
   - Your computer and mobile device must be on the same Wi-Fi network

4. **Start XAMPP**
   - Make sure Apache is running
   - Make sure MySQL is running

5. **Access from Mobile**
   - Open your mobile browser (Chrome, Safari, etc.)
   - Go to: `http://100.64.18.19/playzone-website/frontend/index.html`
   - Replace `100.64.18.19` with your IP if different
   - Replace `playzone-website` with your actual project folder name

## Current Configuration

- **Your IP Address**: 100.64.18.19
- **Project Folder**: playzone-website
- **Frontend URL**: `http://100.64.18.19/playzone-website/frontend/index.html`
- **Backend API**: Automatically configured to use IP address when accessed from mobile

## Troubleshooting

### Can't Access from Mobile
- ✅ Check that Apache is running in XAMPP
- ✅ Verify both devices are on the same Wi-Fi network
- ✅ Check Windows Firewall - it may be blocking incoming connections
- ✅ Try accessing from desktop first: `http://localhost/playzone-website/frontend/index.html`

### CORS Errors
- The backend already has CORS headers configured
- If you see CORS errors, check that the IP address in `frontend/index.html` matches your computer's IP

### Connection Refused
- Make sure Apache is running
- Check that the project folder name in the URL matches your actual folder name
- Verify the IP address is correct

## Windows Firewall Fix (if needed)

If mobile can't connect, you may need to allow Apache through Windows Firewall:

1. Open Windows Defender Firewall
2. Click "Allow an app or feature through Windows Firewall"
3. Find "Apache HTTP Server" and check both "Private" and "Public"
4. If not listed, click "Allow another app" and browse to your Apache installation

