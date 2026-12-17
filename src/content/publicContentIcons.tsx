import type { ReactNode } from 'react';
import { Car, Search, MessageSquare, PlusCircle, Landmark, Gavel, ShieldCheck, ClipboardCheck, UserRound, Store, Wrench, Lock, Eye, LifeBuoy } from 'lucide-react';
import type { IconKey } from './publicContentDefaults';

const ic = 'h-5 w-5';
const MAP: Record<IconKey, ReactNode> = {
  car: <Car className={ic} />, search: <Search className={ic} />, message: <MessageSquare className={ic} />, plus: <PlusCircle className={ic} />,
  landmark: <Landmark className={ic} />, gavel: <Gavel className={ic} />, shield: <ShieldCheck className={ic} />, clipboard: <ClipboardCheck className={ic} />,
  user: <UserRound className={ic} />, store: <Store className={ic} />, wrench: <Wrench className={ic} />, lock: <Lock className={ic} />, eye: <Eye className={ic} />, lifebuoy: <LifeBuoy className={ic} />,
};
export const iconFor = (k: string): ReactNode => MAP[k as IconKey] ?? MAP.car;
