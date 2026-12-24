import { useRef, useState } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import { Check, Copy, Download, Printer } from 'lucide-react';
import { useAuth } from '../hooks/useAuth';
import { Button, Card } from '../components/ui';

export function QrCodePage() {
  const { cafe } = useAuth();
  const [copied, setCopied] = useState(false);
  const qrWrapperRef = useRef<HTMLDivElement>(null);

  if (!cafe) return null;

  const signupUrl = `${window.location.origin}/join/${cafe.slug}`;

  const handleCopy = async () => {
    await navigator.clipboard.writeText(signupUrl);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 2000);
  };

  const handleDownloadSvg = () => {
    const svgEl = qrWrapperRef.current?.querySelector('svg');
    if (!svgEl) return;
    const serialized = new XMLSerializer().serializeToString(svgEl);
    const blob = new Blob([serialized], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `${cafe.slug}-qr.svg`;
    link.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-5">
      <div className="no-print">
        <h1 className="text-2xl font-bold text-espresso-900">Signup QR Code</h1>
        <p className="text-sm text-espresso-700">
          Place this at your counter so customers can join in seconds.
        </p>
      </div>

      <Card className="print-poster mx-auto flex max-w-md flex-col items-center space-y-5 p-8 text-center">
        <div>
          <p className="text-xs font-semibold uppercase tracking-widest text-amber-roast">
            Join our regulars
          </p>
          <h2 className="mt-1 text-2xl font-bold text-espresso-900">{cafe.name}</h2>
          {cafe.address && <p className="mt-1 text-xs text-espresso-700">{cafe.address}</p>}
        </div>

        <div
          ref={qrWrapperRef}
          className="rounded-2xl border-2 border-cream-300 bg-white p-5 shadow-inner"
        >
          <QRCodeSVG
            value={signupUrl}
            size={220}
            level="M"
            fgColor="#3B2416"
            bgColor="#FFFFFF"
          />
        </div>

        <p className="max-w-xs text-sm text-espresso-800">
          Scan with your phone camera to collect visits and unlock rewards.
        </p>
        <p className="break-all rounded-lg bg-cream-200 px-3 py-1.5 text-xs font-medium text-espresso-800">
          {signupUrl}
        </p>
      </Card>

      <div className="no-print mx-auto flex max-w-md flex-wrap justify-center gap-2.5">
        <Button variant="secondary" onClick={() => void handleCopy()}>
          {copied ? <Check className="h-4 w-4 text-sage-600" /> : <Copy className="h-4 w-4" />}
          {copied ? 'Link copied' : 'Copy link'}
        </Button>
        <Button variant="secondary" onClick={handleDownloadSvg}>
          <Download className="h-4 w-4" />
          Download SVG
        </Button>
        <Button onClick={() => window.print()}>
          <Printer className="h-4 w-4" />
          Print poster
        </Button>
      </div>
    </div>
  );
}
