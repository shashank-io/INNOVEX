import QRCode from 'qrcode';

interface IdCardOptions {
    /** Display name on the card */
    name: string;
    /** Role label shown on card, e.g. "Patient", "Doctor" */
    roleLabel: string;
    /** The unique ID (e.g. MED-XXXX-XXXX, DOC-XXXX-XXXX) */
    uniqueId: string;
    /** Optional subtitle line (e.g. specialization, blood group) */
    subtitle?: string;
    /** The exact string to encode in the QR code */
    qrData: string;
    /** Filename for the download (without extension) */
    filename?: string;
}

/**
 * Generates a styled ID card as a PNG and triggers a download.
 * Entirely client-side using canvas rendering.
 */
export async function downloadIdCard(opts: IdCardOptions): Promise<void> {
    const W = 700;
    const H = 420;
    const canvas = document.createElement('canvas');
    canvas.width = W;
    canvas.height = H;
    const ctx = canvas.getContext('2d')!;

    // ── Background gradient ──
    const grad = ctx.createLinearGradient(0, 0, W, H);
    grad.addColorStop(0, '#14b8a6');   // teal-500
    grad.addColorStop(1, '#059669');   // emerald-600
    ctx.fillStyle = grad;
    roundRect(ctx, 0, 0, W, H, 24);
    ctx.fill();

    // ── Subtle decorative circles ──
    ctx.globalAlpha = 0.08;
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(W - 60, 60, 120, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(60, H - 40, 80, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 1;

    // ── Header bar ──
    ctx.fillStyle = 'rgba(255,255,255,0.12)';
    roundRect(ctx, 0, 0, W, 64, 24);
    ctx.fill();
    // Re-clip bottom corners of header
    ctx.fillStyle = 'rgba(255,255,255,0.12)';
    ctx.fillRect(0, 24, W, 40);

    // Header text
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 20px "Inter", "Segoe UI", system-ui, sans-serif';
    ctx.textBaseline = 'middle';
    ctx.fillText('🏥 MedLedger', 28, 32);

    ctx.font = '14px "Inter", "Segoe UI", system-ui, sans-serif';
    ctx.fillStyle = 'rgba(255,255,255,0.8)';
    ctx.textAlign = 'right';
    ctx.fillText(opts.roleLabel.toUpperCase() + ' ID CARD', W - 28, 32);
    ctx.textAlign = 'left';

    // ── QR Code ──
    const qrSize = 180;
    const qrX = 40;
    const qrY = 100;

    // White background for QR
    ctx.fillStyle = '#ffffff';
    roundRect(ctx, qrX - 12, qrY - 12, qrSize + 24, qrSize + 24, 16);
    ctx.fill();

    // Render QR to a temp canvas then draw it
    const qrCanvas = document.createElement('canvas');
    await QRCode.toCanvas(qrCanvas, opts.qrData, {
        width: qrSize,
        margin: 1,
        color: { dark: '#0f766e', light: '#ffffff' },
    });
    ctx.drawImage(qrCanvas, qrX, qrY, qrSize, qrSize);

    // ── Text content ──
    const textX = qrX + qrSize + 50;
    const textMaxW = W - textX - 30;

    // Role label
    ctx.fillStyle = 'rgba(255,255,255,0.7)';
    ctx.font = '600 13px "Inter", "Segoe UI", system-ui, sans-serif';
    ctx.fillText(opts.roleLabel + ' ID', textX, 118);

    // Unique ID (large)
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 30px "Courier New", monospace';
    ctx.fillText(opts.uniqueId, textX, 158);

    // Divider line
    ctx.strokeStyle = 'rgba(255,255,255,0.3)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(textX, 175);
    ctx.lineTo(textX + textMaxW, 175);
    ctx.stroke();

    // Name
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 22px "Inter", "Segoe UI", system-ui, sans-serif';
    ctx.fillText(opts.name, textX, 208);

    // Subtitle
    if (opts.subtitle) {
        ctx.fillStyle = 'rgba(255,255,255,0.8)';
        ctx.font = '16px "Inter", "Segoe UI", system-ui, sans-serif';
        ctx.fillText(opts.subtitle, textX, 240);
    }

    // ── Footer ──
    ctx.fillStyle = 'rgba(255,255,255,0.15)';
    ctx.fillRect(0, H - 52, W, 52);
    // Round only bottom corners
    roundRect(ctx, 0, H - 52, W, 52, 24);
    ctx.fillStyle = 'rgba(255,255,255,0.15)';
    ctx.fill();

    ctx.fillStyle = 'rgba(255,255,255,0.6)';
    ctx.font = '12px "Inter", "Segoe UI", system-ui, sans-serif';
    ctx.fillText('National Digital Health Infrastructure · Secure Health Records', 28, H - 22);

    // ── Trigger download ──
    const link = document.createElement('a');
    link.download = (opts.filename || opts.uniqueId) + '_IDCard.png';
    link.href = canvas.toDataURL('image/png');
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
}

/** Helper to draw a rounded rectangle path */
function roundRect(
    ctx: CanvasRenderingContext2D,
    x: number, y: number, w: number, h: number, r: number,
) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.lineTo(x + w - r, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + r);
    ctx.lineTo(x + w, y + h - r);
    ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    ctx.lineTo(x + r, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - r);
    ctx.lineTo(x, y + r);
    ctx.quadraticCurveTo(x, y, x + r, y);
    ctx.closePath();
}
