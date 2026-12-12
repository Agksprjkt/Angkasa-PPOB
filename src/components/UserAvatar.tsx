'use client';

import {
  Bird,
  Bug,
  Cat,
  Cloud,
  Dog,
  Fish,
  Flame,
  Flower2,
  Ghost,
  Leaf,
  Moon,
  Mountain,
  Rabbit,
  Rocket,
  Smile,
  Snail,
  Snowflake,
  Sparkles,
  Star,
  Sun,
  Turtle,
  Waves,
  Zap,
  type LucideIcon,
} from 'lucide-react';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { cn } from '@/lib/utils';

// Stable per-account pick: the same user always gets the same icon, so the
// avatar never flickers between renders or sessions.
const FALLBACK_ICONS: LucideIcon[] = [
  Cat, Dog, Bird, Fish, Rabbit, Turtle, Snail, Bug,
  Smile, Ghost, Rocket, Star, Sparkles, Zap, Leaf, Flower2,
  Sun, Moon, Cloud, Mountain, Waves, Flame, Snowflake,
];

interface UserAvatarProps {
  name?: string | null;
  image?: string | null;
  size?: 'sm' | 'default' | 'lg';
  className?: string;
  fallbackClassName?: string;
  iconClassName?: string;
}

export default function UserAvatar({
  name,
  image,
  size = 'default',
  className,
  fallbackClassName,
  iconClassName,
}: UserAvatarProps) {
  const savedIconIndex = image?.startsWith('icon:') ? Number(image.slice(5)) : -1;
  const Icon = FALLBACK_ICONS[savedIconIndex] ?? FALLBACK_ICONS[0];
  const imageUrl = image && !image.startsWith('icon:') ? image : null;

  return (
    <Avatar size={size} className={className}>
      {imageUrl ? <AvatarImage src={imageUrl} alt={name ? `Foto ${name}` : 'Foto profil'} /> : null}
      <AvatarFallback className={cn('uppercase', fallbackClassName)}>
        <Icon className={cn('h-1/2 w-1/2', iconClassName)} aria-hidden="true" />
      </AvatarFallback>
    </Avatar>
  );
}
