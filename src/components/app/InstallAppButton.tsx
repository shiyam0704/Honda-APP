import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { Download, Share2 } from "lucide-react";

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

interface Props {
  companyName: string;
  logoUrl?: string | null;
  variant?: "default" | "outline" | "ghost";
  size?: "default" | "sm" | "lg" | "icon";
  className?: string;
}

export function InstallAppButton({ companyName, logoUrl, variant = "outline", size = "sm", className }: Props) {
  const [deferred, setDeferred] = useState<BeforeInstallPromptEvent | null>(null);
  const [installed, setInstalled] = useState(false);
  const [iosOpen, setIosOpen] = useState(false);

  useEffect(() => {
    const onPrompt = (e: Event) => {
      e.preventDefault();
      setDeferred(e as BeforeInstallPromptEvent);
    };
    const onInstalled = () => { setInstalled(true); setDeferred(null); };
    const standalone = window.matchMedia?.("(display-mode: standalone)").matches
      || (window.navigator as unknown as { standalone?: boolean }).standalone === true;
    setInstalled(!!standalone);
    window.addEventListener("beforeinstallprompt", onPrompt);
    window.addEventListener("appinstalled", onInstalled);
    return () => {
      window.removeEventListener("beforeinstallprompt", onPrompt);
      window.removeEventListener("appinstalled", onInstalled);
    };
  }, []);

  if (installed) return null;

  const isIOS = typeof navigator !== "undefined" && /iphone|ipad|ipod/i.test(navigator.userAgent);

  async function handleClick() {
    if (deferred) {
      await deferred.prompt();
      await deferred.userChoice;
      setDeferred(null);
      return;
    }
    if (isIOS) {
      setIosOpen(true);
      return;
    }
    setIosOpen(true);
  }

  return (
    <>
      <Button type="button" variant={variant} size={size} className={className} onClick={handleClick}>
        <Download className="h-4 w-4" /> Install {companyName} app
      </Button>
      <Dialog open={iosOpen} onOpenChange={setIosOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle className="flex items-center gap-3">
              {logoUrl ? (
                <img src={logoUrl} alt="" className="h-8 w-8 rounded-lg object-contain bg-background" />
              ) : null}
              Install {companyName}
            </DialogTitle>
            <DialogDescription>Add this company's app to your home screen.</DialogDescription>
          </DialogHeader>
          <ol className="text-sm space-y-2 list-decimal ml-5">
            <li>Tap the <Share2 className="inline h-4 w-4 -mt-0.5" /> Share button in your browser.</li>
            <li>Scroll and tap <span className="font-semibold">Add to Home Screen</span>.</li>
            <li>Confirm the name and tap <span className="font-semibold">Add</span>.</li>
          </ol>
          <p className="text-xs text-muted-foreground">
            On Android/desktop Chrome, look for the install icon in the address bar if this prompt didn't appear automatically.
          </p>
        </DialogContent>
      </Dialog>
    </>
  );
}
