import React, { useState, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { motion } from 'motion/react';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { TiltWrapper } from '@/components/TiltWrapper';
import { ShoppingCart, BrainCircuit, Activity, Gamepad2, Coffee, Smartphone, AlertTriangle, Clock, Crown, Sparkles, Gem, Trophy, Shield, Tv, MonitorPlay, Utensils, Coins, Key, Copy, Check, Ticket, ExternalLink, Trash2 } from 'lucide-react';
import { HAPTIC_PATTERNS, vibrate } from "@/lib/haptics";
import { useAppContext } from '@/context/AppContext';
import { TourStep, useTour } from '@/components/TourGuide';
import { getActiveStorageNamespace, getLocalDateString } from '@/lib/utils';

export function getStoreItemCost(baseCost: number, uses: number): number {
  const safeBase = Number.isFinite(baseCost) && baseCost > 0 ? baseCost : 0;
  const safeUses = Number.isFinite(uses) ? Math.min(20, Math.max(0, Math.floor(uses))) : 0;
  return Math.floor(safeBase * Math.pow(1.5, safeUses));
}

function getStoreKey(base: string): string {
  const ns = getActiveStorageNamespace();
  return ns && ns !== 'local' ? `${base}_${ns}` : base;
}

interface StoreItem {
 id: number;
 title: string;
 icon: any;
 baseCost: number;
 type: 'high-stimulation' | 'recovery';
 desc: string;
 uses: number;
 cooldownUntil: number | null;
}

const EPIC_ITEMS = [
 { id: 'title_grindset', title: '"The Grindset" Title', icon: Trophy, cost: 5000, type: 'title', value: 'The Grindset', desc: 'A permanent badge of honor showing your dedication.' },
 { id: 'title_iitian', title: '"IITian in Training" Title', icon: Crown, cost: 15000, type: 'title', value: 'IITian in Training', desc: 'The ultimate title for serious aspirants.' },
 { id: 'aura_cosmic', title: 'Cosmic Aura', icon: Sparkles, cost: 25000, type: 'aura', value: 'shadow-md border-purple-500', desc: 'A permanent purple glowing aura for your profile.' },
 { id: 'aura_inferno', title: 'Inferno Aura', icon: Gem, cost: 50000, type: 'aura', value: 'shadow-md border-red-500', desc: 'A blazing red aura to show you are on fire.' },
];

const LEGENDARY_ITEMS = [
 { id: 'aura_focus', title: 'Permanent Focus Aura', icon: Sparkles, cost: 100000, type: 'aura', value: 'shadow-md border-sky-400', desc: 'A legendary blue aura that shows your absolute mastery of deep focus.' },
 { id: 'statue_xp_boost', title: 'XP Multiplier Statue', icon: Trophy, cost: 150000, type: 'title', value: 'XP Multiplier Legend', desc: 'Provides a permanent legendary title and shows your incredible XP farming skills.' },
 { id: 'aura_golden', title: 'Golden God Aura', icon: Gem, cost: 250000, type: 'aura', value: 'shadow-md border-yellow-400', desc: 'The ultimate aura. Radiate pure golden energy.' },
];

const INITIAL_ITEMS: StoreItem[] = [
 { id: 1, title: "15 Min Instagram", icon: Smartphone, baseCost: 500, type: "high-stimulation", desc: "Cost increases slightly with each use to encourage moderation.", uses: 0, cooldownUntil: null },
 { id: 2, title: "30 Min Gaming", icon: Gamepad2, baseCost: 800, type: "high-stimulation", desc: "A great reward after a long study session.", uses: 0, cooldownUntil: null },
 { id: 3, title: "Watch an Episode", icon: Tv, baseCost: 1200, type: "high-stimulation", desc: "Watch one 20-30 min episode of a show.", uses: 0, cooldownUntil: null },
 { id: 4, title: "30 Min Youtube", icon: MonitorPlay, baseCost: 600, type: "high-stimulation", desc: "Watch some videos. Moderation is key.", uses: 0, cooldownUntil: null },
 { id: 5, title: "20 Min Power Nap", icon: Coffee, baseCost: 150, type: "recovery", desc: "Priced low to encourage rest after deep work.", uses: 0, cooldownUntil: null },
 { id: 6, title: "15 Min Walk", icon: Activity, baseCost: 50, type: "recovery", desc: "Highly recommended for a cognitive reset.", uses: 0, cooldownUntil: null },
 { id: 7, title: "Quick Snack", icon: Utensils, baseCost: 100, type: "recovery", desc: "Grab a quick snack without breaking focus later.", uses: 0, cooldownUntil: null },
 { id: 8, title: "Streak Freeze", icon: Shield, baseCost: 1000, type: "recovery", desc: "Protects your streak for a missed day.", uses: 0, cooldownUntil: null },
];

export interface ArcadeKey {
  code: string;
  duration: number;
  purchasedAt: number;
}

export function generateArcadeCode(duration: number): string {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const getPart = () => {
    let part = "";
    if (typeof window !== "undefined" && window.crypto && window.crypto.getRandomValues) {
      const array = new Uint8Array(4);
      window.crypto.getRandomValues(array);
      for (let i = 0; i < 4; i++) {
        part += chars.charAt(array[i] % chars.length);
      }
    } else {
      for (let i = 0; i < 4; i++) {
        part += chars.charAt(Math.floor(Math.random() * chars.length));
      }
    }
    return part;
  };
  return `XM${duration}-${getPart()}-${getPart()}-${getPart()}`;
}

export const RUNNER_GEM_CODES: Record<string, string[]> = {
  "10": [],
  "20": [],
  "30": []
};

export const ARCADE_PASSES = [
  { id: 'arcade_10', title: 'Bronze Arcade Pass', duration: 10, cost: 300, desc: 'Unlocks 10 minutes of study breaks. Earned after watching 1 full lecture (approx. 1 hour) of deep focus.', tag: '10 Min' },
  { id: 'arcade_20', title: 'Silver Arcade Pass', duration: 20, cost: 600, desc: 'Unlocks 20 minutes of high stimulation. Earned after watching 2 full lectures (approx. 2 hours) of deep focus.', tag: '20 Min' },
  { id: 'arcade_30', title: 'Gold Arcade Pass', duration: 30, cost: 900, desc: 'Unlocks 30 minutes of ultimate play. Earned after watching 3 full lectures (approx. 3 hours) of deep focus.', tag: '30 Min' },
];

const Store = React.memo(function Store() {
 const { isLoaded, xp, xpGainedToday, spentXpToday, setSpentXpToday, totalSpentXp, setTotalSpentXp, unlockedItems = [], setUnlockedItems, equippedTitle, setEquippedTitle, equippedAura, setEquippedAura } = useAppContext();
 const { activeStep, setActiveStep, hasCompleted } = useTour();
 
 const spendableXP = Math.max(0, xpGainedToday - spentXpToday);
 const spendableTotalXP = Math.max(0, xp - totalSpentXp);
 const [currentTime, setCurrentTime] = useState(Date.now());
 const spendingLockRef = React.useRef(false);
 const todayKey = getLocalDateString();
 
 const [items, setItems] = useState<StoreItem[]>(() => {
    try {
      const storeKey = getStoreKey('store_items');
      const resetKey = getStoreKey('store_items_last_reset');
      const lastReset = localStorage.getItem(resetKey);
      const saved = localStorage.getItem(storeKey);
      if (saved) {
        const parsed = JSON.parse(saved) as StoreItem[];
        const isNewDay = lastReset !== todayKey;
        return INITIAL_ITEMS.map(defaultItem => {
          const savedItem = parsed.find(s => s.id === defaultItem.id);
          if (!savedItem) return defaultItem;
          return {
            ...defaultItem,
            uses: isNewDay ? 0 : Math.max(0, Math.floor(Number(savedItem.uses) || 0)),
            cooldownUntil: isNewDay ? null : savedItem.cooldownUntil,
          };
        });
      }
    } catch {}
    return INITIAL_ITEMS;
  });
  
  useEffect(() => {
    try {
      localStorage.setItem(getStoreKey('store_items'), JSON.stringify(items));
      localStorage.setItem(getStoreKey('store_items_last_reset'), todayKey);
    } catch {}
  }, [items, todayKey]);

  // Guided tour is launched explicitly from onboarding or Settings.

 const hasActiveCooldown = items.some(
   (item) => item.cooldownUntil !== null && item.cooldownUntil > currentTime,
 );

 useEffect(() => {
   if (!hasActiveCooldown) return;
   const timer = setInterval(() => setCurrentTime(Date.now()), 1000);
   return () => clearInterval(timer);
 }, [hasActiveCooldown]);

 const [arcadeKeys, setArcadeKeys] = useState<ArcadeKey[]>(() => {
    try {
      const saved = localStorage.getItem(getStoreKey('arcade_purchased_keys'));
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });

  // Hydrate arcade keys from cloud-synced unlockedItems while honoring disposed_key tombstones
  useEffect(() => {
    if (unlockedItems && unlockedItems.length > 0) {
      const disposedCodes = new Set<string>();
      unlockedItems.forEach((item) => {
        if (typeof item === 'string' && item.startsWith('disposed_key:')) {
          disposedCodes.add(item.slice('disposed_key:'.length));
        }
      });
      const cloudKeys: ArcadeKey[] = [];
      unlockedItems.forEach((item) => {
        if (typeof item === 'string' && item.startsWith('key:')) {
          const parts = item.split(':');
          if (parts.length >= 4 && !disposedCodes.has(parts[1])) {
            cloudKeys.push({
              code: parts[1],
              duration: parseInt(parts[2], 10) || 10,
              purchasedAt: parseInt(parts[3], 10) || Date.now(),
            });
          }
        }
      });
      setArcadeKeys((prev) => {
        const filteredPrev = prev.filter((k) => !disposedCodes.has(k.code));
        const existingCodes = new Set(filteredPrev.map((k) => k.code));
        const toAdd = cloudKeys.filter((k) => !existingCodes.has(k.code));
        if (toAdd.length > 0 || filteredPrev.length !== prev.length) {
          return [...filteredPrev, ...toAdd];
        }
        return prev;
      });
    }
  }, [unlockedItems]);

  const [issuedCodes, setIssuedCodes] = useState<string[]>(() => {
    try {
      const saved = localStorage.getItem(getStoreKey('arcade_issued_codes'));
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });

  const [copiedCode, setCopiedCode] = useState<string>('');
  const [newPurchase, setNewPurchase] = useState<ArcadeKey | null>(null);
  const [latestCodeCard, setLatestCodeCard] = useState<ArcadeKey | null>(null);
  const [activeArcadeSection, setActiveArcadeSection] = useState<'passes' | 'my-keys'>('passes');

  const [toastMessage, setToastMessage] = useState("");
  const [toastType, setToastType] = useState<'success'|'info'>('success');

  const showToast = (message: string, type: 'success' | 'info' = 'success') => {
    setToastMessage(message);
    setToastType(type);
  };

  useEffect(() => {
    if (toastMessage) {
      const timer = setTimeout(() => {
        setToastMessage("");
      }, 3000);
      return () => clearTimeout(timer);
    }
  }, [toastMessage]);

  useEffect(() => {
    try {
      localStorage.setItem(getStoreKey('arcade_purchased_keys'), JSON.stringify(arcadeKeys));
    } catch {}
  }, [arcadeKeys]);

  useEffect(() => {
    try {
      localStorage.setItem(getStoreKey('arcade_issued_codes'), JSON.stringify(issuedCodes));
    } catch {}
  }, [issuedCodes]);

  const handleCopyCode = (code: string) => {
    navigator.clipboard?.writeText(code).catch(() => {});
    setCopiedCode(code);
    vibrate(HAPTIC_PATTERNS.TAP);
    showToast("Code copied to clipboard!", "success");
    setTimeout(() => {
      setCopiedCode('');
    }, 1500);
  };

  const handleDisposeKey = (code: string) => {
    setArcadeKeys(prev => prev.filter(k => k.code !== code));
    setUnlockedItems(prev => {
      const cleaned = (prev || []).filter(item => !item.startsWith(`key:${code}`));
      const tombstone = `disposed_key:${code}`;
      return cleaned.includes(tombstone) ? cleaned : [...cleaned, tombstone];
    });
    if (latestCodeCard?.code === code) {
      setLatestCodeCard(null);
    }
    if (newPurchase?.code === code) {
      setNewPurchase(null);
    }
    vibrate(HAPTIC_PATTERNS.SUCCESS);
    showToast("Pass key used and permanently disposed!", "success");
  };

  const handlePurchaseArcadePass = (pass: typeof ARCADE_PASSES[0]) => {
    if (spendingLockRef.current) return;
    if (spendableXP < pass.cost) return;
    spendingLockRef.current = true;
    try {
      vibrate(HAPTIC_PATTERNS.SUCCESS);
      setSpentXpToday(prev => (Number.isFinite(prev) ? prev : 0) + pass.cost);
      
      let selectedCode = '';
      let attempts = 0;
      do {
        selectedCode = generateArcadeCode(pass.duration);
        attempts += 1;
      } while (issuedCodes.includes(selectedCode) && attempts < 25);

      const newKey: ArcadeKey = {
        code: selectedCode,
        duration: pass.duration,
        purchasedAt: Date.now()
      };

      setIssuedCodes(prev => [...prev, selectedCode]);
      setArcadeKeys(prev => [newKey, ...prev]);
      setUnlockedItems(prev => [...(prev || []), `key:${selectedCode}:${pass.duration}:${newKey.purchasedAt}`]);
      setNewPurchase(newKey);
      setLatestCodeCard(newKey);
    } finally {
      setTimeout(() => { spendingLockRef.current = false; }, 120);
    }
  };

 const handlePurchase = (id: number) => {
   if (spendingLockRef.current) return;
   const now = Date.now();
   const targetItem = items.find((item) => item.id === id);
   if (!targetItem) return;

   const currentCost = getStoreItemCost(targetItem.baseCost, targetItem.uses);
   if (spendableXP < currentCost) return;
   if (targetItem.cooldownUntil && now < targetItem.cooldownUntil) return;

   spendingLockRef.current = true;
   try {
     vibrate(HAPTIC_PATTERNS.DOUBLE_TAP);
     const newUses = targetItem.uses + 1;
     let newCooldown: number | null = null;
     if (targetItem.type === 'high-stimulation' && newUses >= 3) {
       newCooldown = now + 4 * 60 * 60 * 1000;
     } else if (targetItem.type === 'high-stimulation') {
       newCooldown = now + 1 * 60 * 60 * 1000;
     }

     setCurrentTime(now);
     setSpentXpToday((prev) => (Number.isFinite(prev) ? prev : 0) + currentCost);
     setItems((prevItems) =>
       prevItems.map((item) =>
         item.id === id ? { ...item, uses: newUses, cooldownUntil: newCooldown } : item,
       ),
     );
   } finally {
     setTimeout(() => { spendingLockRef.current = false; }, 120);
   }
 };

 const handleEpicPurchase = (item: any) => {
   if (spendingLockRef.current) return;
   if (spendableTotalXP >= item.cost && !unlockedItems.includes(item.id)) {
     spendingLockRef.current = true;
     try {
       setTotalSpentXp(prev => (Number.isFinite(prev) ? prev : 0) + item.cost);
       setUnlockedItems(prev => (prev.includes(item.id) ? prev : [...prev, item.id]));
     } finally {
       setTimeout(() => { spendingLockRef.current = false; }, 120);
     }
   }
 };

 const handleEquip = (item: any) => {
 if (item.type === 'title') {
 setEquippedTitle(equippedTitle === item.value ? '' : item.value);
 } else if (item.type === 'aura') {
 setEquippedAura(equippedAura === item.value ? '' : item.value);
 }
 };

 const formatTimeLeft = (targetTime: number) => {
 const diff = targetTime - currentTime;
 if (diff <= 0) return null;
 const hours = Math.floor(diff / (1000 * 60 * 60));
 const minutes = Math.floor((diff % (1000 * 60 * 60)) / (1000 * 60));
 const seconds = Math.floor((diff % (1000 * 60)) / 1000);
 return `${hours}h ${minutes}m ${seconds}s`;
 };

 const containerVariants = {
 hidden: { opacity: 0 },
 show: { opacity: 1, transition: { staggerChildren: 0.1 } }
 };

 const itemVariants = {
 hidden: { opacity: 0 },
 show: { 
 opacity: 1, 
 transition: { duration: 0.25, ease: "easeOut" as const } 
 }
 };

 return (
 <div className="space-y-8 pb-12">
 <motion.header variants={itemVariants} initial="hidden" animate="show" className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
 <div>
 <h1 className="text-2xl sm:text-3xl md:text-4xl font-black tracking-tighter bg-clip-text text-transparent bg-gradient-to-r from-amber-500 to-orange-500">
 REWARD CENTER
 </h1>
 <p className="dark:text-amber-400 text-amber-700 font-mono text-xs sm:text-sm mt-1 flex items-center gap-2">
 <BrainCircuit className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
 HEALTHY HABITS TRACKER
 </p>
 </div>
 <div className="grid grid-cols-2 gap-2 sm:gap-4 w-full md:w-auto">
 <Card className="bg-amber-500/10 border-amber-500/30 shadow-md">
 <CardContent className="p-2.5 sm:p-3.5 md:p-4 flex items-center gap-2.5 sm:gap-4">
 <ShoppingCart className="w-5 h-5 sm:w-6 sm:h-6 dark:text-amber-400 text-amber-700 shrink-0" />
 <div>
 <p className="text-[10px] sm:text-xs dark:text-amber-400 text-amber-700/80 font-mono uppercase tracking-wider">Daily XP</p>
 <p className="text-lg sm:text-2xl font-bold font-mono dark:text-white text-slate-900">{spendableXP.toLocaleString()}</p>
 </div>
 </CardContent>
 </Card>
 <Card className="bg-purple-500/10 border-purple-500/30 shadow-md">
 <CardContent className="p-2.5 sm:p-3.5 md:p-4 flex items-center gap-2.5 sm:gap-4">
 <Coins className="w-5 h-5 sm:w-6 sm:h-6 dark:text-purple-400 text-purple-700 shrink-0" />
 <div>
 <p className="text-[10px] sm:text-xs dark:text-purple-400 text-purple-700/80 font-mono uppercase tracking-wider">Total XP</p>
 <p className="text-lg sm:text-2xl font-bold font-mono dark:text-white text-slate-900">{spendableTotalXP.toLocaleString()}</p>
 </div>
 </CardContent>
 </Card>
 </div>
 </motion.header>

 <TourStep
 id="store-intro"
 title="Reward Center"
 description="Exchange your hard-earned XP for breaks and rewards. High-stimulation rewards cost more and have cooldowns to protect your dopamine levels for studying."
 position="bottom"
 >
 <motion.div variants={itemVariants} initial="hidden" whileInView="show" viewport={{ once: true, margin: "-50px" }} className="bg-amber-500/10 border border-amber-500/30 rounded-xl p-3.5 sm:p-5 mb-6 sm:mb-8 flex items-start gap-3 sm:gap-4 space-y-0">
 <AlertTriangle className="w-6 h-6 sm:w-8 sm:h-8 dark:text-amber-400 text-amber-700 shrink-0 mt-0.5" />
 <div>
 <h2 className="text-sm sm:text-base font-bold dark:text-amber-400 text-amber-700 mb-1 uppercase tracking-wider">Mindful Breaks Enabled</h2>
 <p className="text-xs sm:text-sm dark:text-slate-300 text-slate-600 leading-relaxed">
 Taking breaks is important, but balancing them with deep work is key. High-stimulation activities cost more XP to encourage mindful consumption and maintain your focus for IIT JEE.
 </p>
 </div>
 </motion.div>
 </TourStep>

 <motion.div variants={containerVariants} initial="hidden" whileInView="show" viewport={{ once: true, margin: "-50px" }} className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-3.5 md:gap-5">
 {items.map((item) => {
 const Icon = item.icon;
 const currentCost = getStoreItemCost(item.baseCost, item.uses);
 const isAffordable = spendableXP >= currentCost;
 const isHighStimulation = item.type === 'high-stimulation';
 const isOnCooldown = item.cooldownUntil && currentTime < item.cooldownUntil;
 const timeLeft = isOnCooldown ? formatTimeLeft(item.cooldownUntil!) : null;

 return (
 <motion.div
 key={item.id}
 >
 <TiltWrapper tiltAmount={6} className="h-full">
 <Card className={`h-full flex flex-col relative overflow-hidden rounded-xl border ${
 isOnCooldown ? 'dark:border-slate-700 border-slate-300 dark:bg-slate-900/50 bg-white opacity-75' :
 isHighStimulation ? 'border-amber-500/20 bg-amber-500/5 hover:border-amber-500/50' : 'border-emerald-500/20 bg-emerald-500/5 hover:border-emerald-500/50'
 }`}>
 {isOnCooldown && (
 <div className="absolute inset-0 dark:bg-black/90 bg-slate-50/90 backdrop-blur-xs z-10 flex flex-col items-center justify-center text-center p-2 sm:p-3">
 <Clock className="w-5 h-5 sm:w-6 sm:h-6 dark:text-amber-400 text-amber-700 mb-1" />
 <span className="font-bold dark:text-amber-400 text-amber-700 uppercase tracking-wider text-[10px] sm:text-xs">Cooldown Active</span>
 <span className="font-mono dark:text-white text-slate-900 text-xs sm:text-sm mt-0.5">{timeLeft}</span>
 </div>
 )}
 <CardHeader className="p-2.5 sm:p-4 pb-1 sm:pb-2">
 <div className="flex justify-between items-start mb-1.5 sm:mb-3">
 <div className={`w-8 h-8 sm:w-10 sm:h-10 rounded-lg flex items-center justify-center ${
 isHighStimulation ? 'bg-amber-500/20 dark:text-amber-400 text-amber-700 shadow-sm' : 'bg-emerald-500/20 dark:text-emerald-400 text-emerald-700'
 }`}>
 <Icon className="w-4 h-4 sm:w-5 sm:h-5" />
 </div>
 {isHighStimulation && item.uses > 0 && (
 <span className="text-[9px] sm:text-[10px] font-mono font-bold bg-amber-500/20 dark:text-amber-400 text-amber-700 px-1 sm:px-1.5 py-0.5 rounded leading-none">
 {item.uses}/3
 </span>
 )}
 </div>
 <CardTitle className="text-xs sm:text-base font-bold dark:text-slate-100 text-slate-900 leading-tight line-clamp-1">{item.title}</CardTitle>
 <CardDescription className="text-[10px] sm:text-xs mt-1 dark:text-slate-400 text-slate-600 line-clamp-2 min-h-[26px] sm:min-h-[34px] leading-tight">{item.desc}</CardDescription>
 </CardHeader>
 <CardContent className="mt-auto p-2.5 sm:p-4 pt-1.5 sm:pt-3">
 <div className="flex items-center justify-between mb-2 sm:mb-3">
 <span className="text-[10px] sm:text-xs dark:text-slate-400 text-slate-600">Cost</span>
 <span className={`font-mono font-bold text-xs sm:text-base ${isHighStimulation ? 'dark:text-amber-400 text-amber-700' : 'dark:text-emerald-400 text-emerald-700'}`}>
 {currentCost} XP
 </span>
 </div>
 <Button 
 className={`w-full font-bold tracking-tight sm:tracking-wider text-[10px] sm:text-xs py-1.5 sm:py-2.5 px-1 h-auto ${isHighStimulation ? 'bg-amber-600 hover:bg-amber-500 text-white' : 'bg-emerald-600 hover:bg-emerald-500 text-white'}`}
 variant="default"
 disabled={!isAffordable || isOnCooldown}
 onClick={() => handlePurchase(item.id)}
 >
 {!isAffordable && !isOnCooldown ? 'NO XP' : 'BUY'}
 </Button>
 </CardContent>
 </Card>
 </TiltWrapper>
 </motion.div>
 );
 })}
 </motion.div>

 {/* Runner-Gem Arcade Section */}
 <motion.div variants={itemVariants} initial="hidden" whileInView="show" viewport={{ once: true, margin: "-50px" }} className="mt-16 pt-8 border-t dark:border-white/10 border-black/10">
   <div className="flex flex-col lg:flex-row justify-between items-start lg:items-center gap-6 mb-8">
     <div>
       <h2 className="text-3xl font-black tracking-tighter bg-clip-text text-transparent bg-gradient-to-r from-cyan-500 via-blue-500 to-purple-500 flex items-center gap-3">
         <Gamepad2 className="w-8 h-8 text-cyan-500 icon-glow-cyan" />
         RUNNER-GEM ARCADE
       </h2>
       <p className="dark:text-slate-400 text-slate-600 font-mono text-sm mt-1">
         Dopamine-balanced high stimulation game break passes. Buy passes and manage your active keys below.
       </p>
     </div>

     {/* Arcade Tabs */}
     <div className="flex bg-slate-100 dark:bg-slate-900 p-1 rounded-lg border border-slate-200 dark:border-slate-800 self-stretch sm:self-auto">
       <button
         onClick={() => setActiveArcadeSection('passes')}
         className={`flex-1 sm:flex-initial px-4 py-2 rounded-md text-xs font-bold tracking-wider uppercase transition-all duration-200 flex items-center justify-center gap-2 ${
           activeArcadeSection === 'passes'
             ? 'bg-gradient-to-r from-cyan-500 to-blue-600 text-white shadow-md'
             : 'text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
         }`}
       >
         <Ticket className="w-4 h-4" />
         Buy Passes
       </button>
       <button
         onClick={() => setActiveArcadeSection('my-keys')}
         className={`flex-1 sm:flex-initial px-4 py-2 rounded-md text-xs font-bold tracking-wider uppercase transition-all duration-200 flex items-center justify-center gap-2 relative ${
           activeArcadeSection === 'my-keys'
             ? 'bg-gradient-to-r from-blue-500 to-purple-600 text-white shadow-md'
             : 'text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
         }`}
       >
         <Key className="w-4 h-4" />
         My Keys
         {arcadeKeys.length > 0 && (
           <span className="absolute -top-1.5 -right-1 px-1.5 py-0.5 bg-cyan-500 text-[10px] text-white font-black rounded-full leading-none animate-bounce">
             {arcadeKeys.length}
           </span>
         )}
       </button>
     </div>
   </div>

   {latestCodeCard && (
     <motion.div 
       initial={{ opacity: 0, y: -15 }}
       animate={{ opacity: 1, y: 0 }}
       exit={{ opacity: 0, y: -15 }}
       className="mb-8"
     >
       <Card className="border-2 border-cyan-500/40 dark:bg-slate-950/40 bg-white relative overflow-hidden shadow-lg shadow-cyan-500/5">
         <div className="absolute top-0 left-0 right-0 h-1.5 bg-gradient-to-r from-cyan-400 via-blue-500 to-purple-500" />
         <CardHeader className="pb-3 flex flex-row items-start justify-between">
           <div className="flex items-center gap-3">
             <div className="p-2 bg-cyan-500/10 text-cyan-500 rounded-lg animate-pulse">
               <Gamepad2 className="w-5 h-5" />
             </div>
             <div>
               <CardTitle className="text-base font-bold dark:text-slate-100 text-slate-900 flex items-center gap-2">
                 <span>Your Unlocked Game Pass Key</span>
                 <span className="text-[10px] bg-cyan-500 text-white font-mono px-2 py-0.5 rounded-full uppercase tracking-wider animate-bounce">
                   Active
                 </span>
               </CardTitle>
               <CardDescription className="text-xs mt-0.5">
                 Unlock duration: <strong className="dark:text-white text-slate-900">{latestCodeCard.duration} Minutes</strong>
               </CardDescription>
             </div>
           </div>
           <button 
             onClick={() => {
               setLatestCodeCard(null);
               vibrate(HAPTIC_PATTERNS.TAP);
             }}
             className="text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 transition-colors p-1 text-lg font-bold"
             title="Dismiss"
           >
             ✕
           </button>
         </CardHeader>
         <CardContent className="space-y-4">
           <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-4 p-4 rounded-xl bg-slate-950 text-slate-100 border border-slate-800">
             <div className="space-y-1">
               <span className="text-[10px] uppercase font-mono tracking-widest text-slate-400">Game Code:</span>
               <p className="font-mono text-xl font-black text-cyan-400 tracking-widest select-all">
                 {latestCodeCard.code}
               </p>
             </div>
             <Button
               onClick={() => handleCopyCode(latestCodeCard.code)}
               className={`sm:w-auto w-full font-bold text-xs tracking-wider uppercase ${
                 copiedCode === latestCodeCard.code 
                   ? 'bg-emerald-500 hover:bg-emerald-600 text-white' 
                   : 'bg-cyan-500 hover:bg-cyan-600 text-slate-950'
               }`}
             >
               {copiedCode === latestCodeCard.code ? (
                 <span className="flex items-center gap-1.5">
                   <Check className="w-4 h-4 text-white" />
                   COPIED!
                 </span>
               ) : (
                 <span className="flex items-center gap-1.5">
                   <Copy className="w-4 h-4" />
                   COPY KEY
                 </span>
               )}
             </Button>
           </div>

           <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pt-2">
             <div className="text-xs text-slate-600 dark:text-slate-400 flex items-start gap-2 max-w-xl">
               <span className="text-cyan-500 font-bold text-sm">ℹ</span>
               <p className="leading-relaxed">
                 <strong>How to play:</strong> Click the launcher button to open the game in a new tab, then <strong>paste this code in the app</strong> when prompted to start your dopamine-balanced high stimulation study break!
               </p>
             </div>
             
             <div className="flex flex-wrap gap-2 shrink-0 self-start sm:self-auto">
               <Button
                 variant="outline"
                 className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg font-bold text-xs uppercase tracking-wider border-rose-500/30 text-rose-500 hover:bg-rose-500/10 bg-transparent transition-all"
                 onClick={() => handleDisposeKey(latestCodeCard.code)}
               >
                 <Trash2 className="w-4 h-4" />
                 <span>Used & Dispose</span>
               </Button>

               <a 
                 href="https://runner-gem.vercel.app" 
                 target="_blank" 
                 rel="noreferrer"
                 className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-lg font-bold text-xs uppercase tracking-wider bg-gradient-to-r from-cyan-500 to-blue-600 hover:from-cyan-400 hover:to-blue-500 text-white shadow-md hover:shadow-cyan-500/20 transition-all"
                 onClick={() => {
                   vibrate(HAPTIC_PATTERNS.TAP);
                   showToast("Launching Runner-Gem Game in a new tab...", "info");
                 }}
               >
                 <span>Launch Game</span>
                 <ExternalLink className="w-4 h-4" />
               </a>
             </div>
           </div>
         </CardContent>
       </Card>
     </motion.div>
   )}

   {/* Tab Content: Purchase Passes */}
   {activeArcadeSection === 'passes' && (
     <div className="grid grid-cols-2 lg:grid-cols-3 gap-2.5 sm:gap-4 md:gap-5">
       {ARCADE_PASSES.map((pass) => {
         const isAffordable = spendableXP >= pass.cost;
         const isBronze = pass.duration === 10;
         const isSilver = pass.duration === 20;
         const gradientClass = isBronze 
           ? 'from-amber-600 to-orange-700' 
           : isSilver 
             ? 'from-slate-400 to-slate-600' 
             : 'from-yellow-500 to-amber-600';
         
         const textGlowClass = isBronze
           ? 'icon-glow-amber'
           : isSilver
             ? 'icon-glow-blue'
             : 'icon-glow-yellow';

         return (
           <TiltWrapper key={pass.id} tiltAmount={6} className="h-full">
             <Card className="h-full flex flex-col relative overflow-hidden rounded-xl border border-cyan-500/10 dark:bg-slate-950/40 bg-white hover:border-cyan-500/30 transition-all duration-300">
               <div className={`absolute top-0 left-0 right-0 h-1 sm:h-1.5 bg-gradient-to-r ${
                 isBronze ? 'from-orange-500 to-amber-600' : isSilver ? 'from-cyan-400 to-blue-500' : 'from-yellow-400 via-amber-500 to-yellow-600'
               }`} />
               <CardHeader className="p-2.5 sm:p-5 pb-1 sm:pb-2">
                 <div className="flex justify-between items-start">
                   <div className={`w-8 h-8 sm:w-12 sm:h-12 rounded-lg sm:rounded-xl flex items-center justify-center mb-2 sm:mb-4 text-white bg-gradient-to-br ${gradientClass} shadow-md`}>
                     <Gamepad2 className={`w-4 h-4 sm:w-6 sm:h-6 ${textGlowClass}`} />
                   </div>
                   <span className="text-[8.5px] sm:text-xs font-mono font-bold bg-cyan-500/10 dark:text-cyan-400 text-cyan-700 px-1.5 sm:px-2.5 py-0.5 sm:py-1 rounded-full border border-cyan-500/20">
                     {pass.tag}
                   </span>
                 </div>
                 <CardTitle className="text-xs sm:text-base md:text-xl font-bold dark:text-slate-100 text-slate-900 line-clamp-1">{pass.title}</CardTitle>
                 <CardDescription className="text-[9.5px] sm:text-xs mt-1 dark:text-slate-400 text-slate-600 line-clamp-2 min-h-[26px] sm:min-h-[40px] leading-tight">
                   {pass.desc}
                 </CardDescription>
               </CardHeader>
               <CardContent className="mt-auto p-2.5 sm:p-4 pt-2 sm:pt-4 border-t dark:border-white/5 border-black/5 bg-slate-50/50 dark:bg-black/20">
                 <div className="flex items-center justify-between mb-2 sm:mb-4">
                   <span className="text-[10px] sm:text-xs font-mono dark:text-slate-400 text-slate-600 uppercase">Cost</span>
                   <span className="font-mono font-black text-xs sm:text-lg dark:text-cyan-400 text-cyan-700">
                     {pass.cost.toLocaleString()} XP
                   </span>
                 </div>
                 <Button
                   className={`w-full font-bold tracking-tight sm:tracking-wider text-[9px] sm:text-xs py-2 sm:py-3.5 px-1 h-auto ${
                     isAffordable 
                       ? 'bg-gradient-to-r from-cyan-500 to-blue-600 hover:from-cyan-400 hover:to-blue-500 text-white shadow-lg shadow-cyan-500/20' 
                       : 'bg-slate-100 dark:bg-slate-900 text-slate-400 border border-slate-200 dark:border-slate-800'
                   }`}
                   variant="default"
                   disabled={!isAffordable}
                   onClick={() => handlePurchaseArcadePass(pass)}
                 >
                   {isAffordable ? (
                     <>
                       <span className="sm:hidden">GET PASS</span>
                       <span className="hidden sm:inline">PURCHASE & GET CODE</span>
                     </>
                   ) : (
                     <>
                       <span className="sm:hidden">NO XP</span>
                       <span className="hidden sm:inline">INSUFFICIENT DAILY XP</span>
                     </>
                   )}
                 </Button>
               </CardContent>
             </Card>
           </TiltWrapper>
         );
       })}
     </div>
   )}

   {/* Tab Content: My Keys */}
   {activeArcadeSection === 'my-keys' && (
     <Card className="border border-slate-200 dark:border-slate-800 dark:bg-slate-950/40 bg-white">
       <CardHeader className="pb-4">
         <CardTitle className="text-lg flex items-center gap-2">
           <Key className="w-5 h-5 text-blue-500" />
           Your Purchased Access Keys
         </CardTitle>
         <CardDescription className="text-xs">
           Paste these codes in your Runner-Gem game client to activate your playtime. These do not expire until used.
         </CardDescription>
       </CardHeader>
       <CardContent>
         {arcadeKeys.length === 0 ? (
           <div className="text-center py-12 text-slate-400 border border-dashed border-slate-200 dark:border-slate-800 rounded-lg">
             <Ticket className="w-12 h-12 mx-auto mb-3 text-slate-300 dark:text-slate-700" />
             <p className="font-bold">No active passes yet</p>
             <p className="text-xs mt-1 text-slate-400 max-w-sm mx-auto">
               Purchase an Arcade Pass using your Daily XP break balance to generate unique access codes!
             </p>
             <Button
               variant="outline"
               className="mt-4 text-xs border-cyan-500/30 text-cyan-500 hover:bg-cyan-500/10"
               onClick={() => setActiveArcadeSection('passes')}
             >
               View Available Passes
             </Button>
           </div>
         ) : (
           <div className="space-y-3 max-h-[400px] overflow-y-auto pr-2">
             {arcadeKeys.map((key) => {
               const isCopied = copiedCode === key.code;
               const dateStr = new Date(key.purchasedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
               return (
                 <div
                   key={key.code}
                   className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between p-3.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/40 gap-3"
                 >
                   <div className="flex items-center gap-3">
                     <div className={`w-8 h-8 rounded-full flex items-center justify-center font-bold text-xs ${
                       key.duration === 10 ? 'bg-amber-500/20 text-amber-500' : key.duration === 20 ? 'bg-cyan-500/20 text-cyan-500' : 'bg-yellow-500/20 text-yellow-500'
                     }`}>
                       {key.duration}m
                     </div>
                     <div>
                       <p className="font-mono font-bold text-sm select-all dark:text-white text-slate-900 tracking-wider">
                         {key.code}
                       </p>
                       <p className="text-[10px] text-slate-500 dark:text-slate-400 font-mono mt-0.5">
                         Purchased today at {dateStr} • Code Active
                       </p>
                     </div>
                   </div>

                   <Button
                     variant="outline"
                     size="sm"
                     className={`text-xs font-bold gap-1.5 self-start sm:self-auto ${
                       isCopied 
                         ? 'border-emerald-500/40 text-emerald-500 dark:bg-emerald-500/10 bg-emerald-50' 
                         : 'border-slate-200 dark:border-slate-800 hover:bg-cyan-500/10 hover:text-cyan-500'
                     }`}
                     onClick={() => handleCopyCode(key.code)}
                   >
                     {isCopied ? (
                       <>
                         <Check className="w-3.5 h-3.5 text-emerald-500" />
                         COPIED
                       </>
                     ) : (
                       <>
                         <Copy className="w-3.5 h-3.5" />
                         COPY KEY
                       </>
                     )}
                   </Button>

                   <Button
                     variant="outline"
                     size="sm"
                     className="text-xs font-bold gap-1.5 border-rose-500/30 text-rose-500 hover:bg-rose-500/10 self-start sm:self-auto"
                     onClick={() => handleDisposeKey(key.code)}
                     title="Mark as used and permanently dispose of code"
                   >
                     <Trash2 className="w-3.5 h-3.5" />
                     DISPOSE
                   </Button>
                 </div>
               );
             })}
           </div>
         )}
       </CardContent>
     </Card>
   )}

   {/* Purchase Success Overlay Modal */}
   {typeof document !== 'undefined' && newPurchase && createPortal(
     <div className="fixed inset-0 z-[99999] flex items-center justify-center p-4 bg-black/80 backdrop-blur-md">
       <motion.div
         initial={{ scale: 0.9, y: 20, opacity: 0 }}
         animate={{ scale: 1, y: 0, opacity: 1 }}
         className="relative max-w-md w-full bg-slate-900 border border-cyan-500/30 rounded-2xl p-6 shadow-2xl text-center"
       >
         <div className="absolute top-3 right-3">
           <button
             onClick={() => setNewPurchase(null)}
             className="text-slate-400 hover:text-white text-xl p-1"
           >
             ✕
           </button>
         </div>

         <div className="w-16 h-16 mx-auto bg-gradient-to-tr from-cyan-500 to-blue-600 rounded-full flex items-center justify-center mb-4 text-white shadow-lg animate-pulse">
           <Key className="w-8 h-8 icon-glow-cyan" />
         </div>

         <h3 className="text-2xl font-black text-transparent bg-clip-text bg-gradient-to-r from-cyan-400 to-blue-500 uppercase tracking-tighter">
           Pass Unlocked!
         </h3>
         <p className="text-xs text-slate-400 font-mono mt-1">
           {newPurchase.duration} MINUTES RUNNER-GEM ACCESS CODE
         </p>

         <div className="my-6 p-4 rounded-xl bg-slate-950 border border-slate-800 text-center relative group">
           <div className="absolute top-1 right-2 text-[9px] font-mono text-slate-500 group-hover:text-cyan-400 transition-colors uppercase">
             Click to select all
           </div>
           <p className="font-mono text-xl font-extrabold tracking-widest text-cyan-400 select-all py-1">
             {newPurchase.code}
           </p>
         </div>

         <p className="text-xs text-slate-300 max-w-xs mx-auto leading-relaxed">
           Copy this unique code and paste it inside your Runner-Gem client to automatically trigger your study break timer!
         </p>

         <div className="mt-6 flex gap-3">
           <Button
             className="flex-1 font-bold tracking-wider py-5 bg-gradient-to-r from-cyan-500 to-blue-600 hover:from-cyan-400 hover:to-blue-500 text-white"
             onClick={() => handleCopyCode(newPurchase.code)}
           >
             {copiedCode === newPurchase.code ? (
               <span className="flex items-center justify-center gap-1.5">
                 <Check className="w-4 h-4 text-white" />
                 COPIED!
               </span>
             ) : (
               <span className="flex items-center justify-center gap-1.5">
                 <Copy className="w-4 h-4" />
                 COPY CODE KEY
               </span>
             )}
           </Button>
           <Button
             variant="outline"
             className="font-bold border-slate-700 text-slate-300 hover:text-white"
             onClick={() => setNewPurchase(null)}
           >
             DONE
           </Button>
         </div>
       </motion.div>
     </div>,
     document.body
   )}
 </motion.div>

 {/* Epic Permanent Rewards */}
 <motion.div variants={itemVariants} initial="hidden" whileInView="show" viewport={{ once: true, margin: "-50px" }} className="mt-16 pt-8 border-t dark:border-white/10 border-black/10">
 <div className="mb-8">
 <h2 className="text-3xl font-black tracking-tighter bg-clip-text text-transparent bg-gradient-to-r from-purple-500 to-pink-500">
 EPIC REWARDS
 </h2>
 <p className="dark:text-slate-400 text-slate-600 font-mono text-sm mt-1">
 Permanent vanity upgrades. Save up your XP for these legendary items.
 </p>
 </div>

 <div className="grid grid-cols-2 gap-2.5 sm:gap-4 md:gap-5">
 {EPIC_ITEMS.map((item) => {
 const Icon = item.icon;
 const isOwned = unlockedItems.includes(item.id);
 const isEquipped = item.type === 'title' ? equippedTitle === item.value : equippedAura === item.value;
 const isAffordable = spendableTotalXP >= item.cost;

 return (
 <TiltWrapper key={item.id} tiltAmount={5} className="h-full">
 <Card className={`h-full flex flex-col relative overflow-hidden rounded-xl border ${isOwned ? 'border-purple-500/50 bg-purple-900/10' : 'dark:border-slate-800 border-slate-200 dark:bg-slate-900/50 bg-white'} hover:border-purple-500/70 transition-colors`}>
 {isOwned && (
 <div className="absolute top-2 right-2 px-1.5 py-0.5 bg-purple-500/20 dark:text-purple-400 text-purple-700 text-[8px] sm:text-[10px] font-bold font-mono rounded-full border border-purple-500/30">
 OWNED
 </div>
 )}
 <CardHeader className="p-2.5 sm:p-5 pb-1 sm:pb-2">
 <div className="w-8 h-8 sm:w-12 sm:h-12 rounded-lg sm:rounded-xl flex items-center justify-center mb-2 sm:mb-3 bg-purple-500/20 dark:text-purple-400 text-purple-700 shadow-md">
 <Icon className="w-4 h-4 sm:w-6 sm:h-6" />
 </div>
 <CardTitle className="text-xs sm:text-base md:text-lg font-bold dark:text-slate-100 text-slate-900 line-clamp-1">{item.title}</CardTitle>
 <CardDescription className="text-[9.5px] sm:text-xs mt-0.5 sm:mt-1 dark:text-slate-400 text-slate-600 line-clamp-2 min-h-[24px] sm:min-h-[34px] leading-tight">{item.desc}</CardDescription>
 </CardHeader>
 <CardContent className="mt-auto p-2.5 sm:p-5 pt-1.5 sm:pt-2">
 <div className="flex items-center justify-between mb-2 sm:mb-4">
 <span className="text-[10px] sm:text-xs dark:text-slate-400 text-slate-600">Cost</span>
 <span className="font-mono font-bold text-xs sm:text-lg dark:text-purple-400 text-purple-700">
 {item.cost.toLocaleString()} XP
 </span>
 </div>
 {isOwned ? (
 <Button 
 className={`w-full font-bold tracking-tight sm:tracking-wider text-[9px] sm:text-xs py-1.5 sm:py-2.5 px-1 h-auto ${isEquipped ? 'bg-slate-700 hover:bg-slate-600 dark:text-white text-slate-900' : 'bg-purple-600 hover:bg-purple-500 dark:text-white text-slate-900'}`}
 variant="default"
 onClick={() => handleEquip(item)}
 >
 {isEquipped ? 'UNEQUIP' : 'EQUIP'}
 </Button>
 ) : (
 <Button 
 className="w-full font-bold tracking-tight sm:tracking-wider text-[9px] sm:text-xs py-1.5 sm:py-2.5 px-1 h-auto dark:bg-slate-800 bg-slate-100 hover:bg-purple-900 text-white border border-purple-500/30 hover:border-purple-500"
 variant="outline"
 disabled={!isAffordable}
 onClick={() => handleEpicPurchase(item)}
 >
 {!isAffordable ? (
   <>
     <span className="sm:hidden">NO XP</span>
     <span className="hidden sm:inline">INSUFFICIENT XP</span>
   </>
 ) : (
   <>
     <span className="sm:hidden">UNLOCK</span>
     <span className="hidden sm:inline">UNLOCK PERMANENTLY</span>
   </>
 )}
 </Button>
 )}
 </CardContent>
 </Card>
 </TiltWrapper>
 );
 })}
 </div>
 </motion.div>

 {/* Legendary Permanent Rewards */}
 <motion.div variants={itemVariants} initial="hidden" whileInView="show" viewport={{ once: true, margin: "-50px" }} className="mt-16 pt-8 border-t dark:border-white/10 border-black/10">
 <div className="mb-8">
 <h2 className="text-3xl font-black tracking-tighter bg-clip-text text-transparent bg-gradient-to-r from-yellow-400 to-yellow-600">
 LEGENDARY REWARDS
 </h2>
 <p className="dark:text-slate-400 text-slate-600 font-mono text-sm mt-1">
 The ultimate vanity upgrades. Only for the most dedicated users.
 </p>
 </div>

 <div className="grid grid-cols-2 gap-2.5 sm:gap-4 md:gap-5">
 {LEGENDARY_ITEMS.map((item) => {
 const Icon = item.icon;
 const isOwned = unlockedItems.includes(item.id);
 const isEquipped = item.type === 'title' ? equippedTitle === item.value : equippedAura === item.value;
 const isAffordable = spendableTotalXP >= item.cost;

 return (
 <TiltWrapper key={item.id} tiltAmount={5} className="h-full">
 <Card className={`h-full flex flex-col relative overflow-hidden rounded-xl border ${isOwned ? 'border-yellow-500/50 bg-yellow-900/10' : 'dark:border-slate-800 border-slate-200 dark:bg-slate-900/50 bg-white'} hover:border-yellow-500/70 transition-colors`}>
 {isOwned && (
 <div className="absolute top-2 right-2 px-1.5 py-0.5 bg-yellow-500/20 dark:text-yellow-400 text-yellow-700 text-[8px] sm:text-[10px] font-bold font-mono rounded-full border border-yellow-500/30">
 OWNED
 </div>
 )}
 <CardHeader className="p-2.5 sm:p-5 pb-1 sm:pb-2">
 <div className="w-8 h-8 sm:w-12 sm:h-12 rounded-lg sm:rounded-xl flex items-center justify-center mb-2 sm:mb-3 bg-yellow-500/20 dark:text-yellow-400 text-yellow-700 shadow-md">
 <Icon className="w-4 h-4 sm:w-6 sm:h-6" />
 </div>
 <CardTitle className="text-xs sm:text-base md:text-lg font-bold dark:text-slate-100 text-slate-900 line-clamp-1">{item.title}</CardTitle>
 <CardDescription className="text-[9.5px] sm:text-xs mt-0.5 sm:mt-1 dark:text-slate-400 text-slate-600 line-clamp-2 min-h-[24px] sm:min-h-[34px] leading-tight">{item.desc}</CardDescription>
 </CardHeader>
 <CardContent className="mt-auto p-2.5 sm:p-5 pt-1.5 sm:pt-2">
 <div className="flex items-center justify-between mb-2 sm:mb-4">
 <span className="text-[10px] sm:text-xs dark:text-slate-400 text-slate-600">Cost</span>
 <span className="font-mono font-bold text-xs sm:text-lg dark:text-yellow-400 text-yellow-700">
 {item.cost.toLocaleString()} XP
 </span>
 </div>
 {isOwned ? (
 <Button 
 className={`w-full font-bold tracking-tight sm:tracking-wider text-[9px] sm:text-xs py-1.5 sm:py-2.5 px-1 h-auto ${isEquipped ? 'bg-slate-700 hover:bg-slate-600 dark:text-white text-slate-900' : 'bg-yellow-600 hover:bg-yellow-500 text-black'}`}
 variant="default"
 onClick={() => handleEquip(item)}
 >
 {isEquipped ? 'UNEQUIP' : 'EQUIP'}
 </Button>
 ) : (
 <Button 
 className="w-full font-bold tracking-tight sm:tracking-wider text-[9px] sm:text-xs py-1.5 sm:py-2.5 px-1 h-auto dark:bg-slate-800 bg-slate-100 hover:bg-yellow-900 text-white border border-yellow-500/30 hover:border-yellow-500"
 variant="outline"
 disabled={!isAffordable}
 onClick={() => handleEpicPurchase(item)}
 >
 {!isAffordable ? (
   <>
     <span className="sm:hidden">NO XP</span>
     <span className="hidden sm:inline">INSUFFICIENT XP</span>
   </>
 ) : (
   <>
     <span className="sm:hidden">UNLOCK</span>
     <span className="hidden sm:inline">UNLOCK PERMANENTLY</span>
   </>
 )}
 </Button>
 )}
 </CardContent>
 </Card>
 </TiltWrapper>
 );
 })}
 </div>
 </motion.div>

 {toastMessage && (
   <div className="fixed bottom-6 right-6 z-50 flex items-center gap-3 px-4 py-3 rounded-xl border dark:bg-slate-950/95 bg-white border-cyan-500/20 shadow-2xl animate-in fade-in slide-in-from-bottom-4 duration-300">
     <div className={`p-1.5 rounded-lg ${toastType === 'success' ? 'bg-emerald-500/10 text-emerald-500' : 'bg-cyan-500/10 text-cyan-500'}`}>
       <Check className="w-4 h-4" />
     </div>
     <p className="text-xs font-medium dark:text-slate-200 text-slate-800">{toastMessage}</p>
   </div>
 )}
 </div>
 );
});

export default Store;
