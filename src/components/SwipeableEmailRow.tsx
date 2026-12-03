import React, { useRef, useState } from 'react';
import { Mail, MailOpen, Trash2 } from 'lucide-react';

interface SwipeableEmailRowProps {
  canSwipeRead: boolean;
  canSwipeTrash: boolean;
  isRead: boolean;
  onSwipeRight: () => void;
  onSwipeLeft: () => void;
  children: React.ReactNode;
}

const SWIPE_THRESHOLD_PX = 80;
const MAX_SWIPE_DISTANCE_PX = 132;

export const SwipeableEmailRow: React.FC<SwipeableEmailRowProps> = ({
  canSwipeRead,
  canSwipeTrash,
  isRead,
  onSwipeRight,
  onSwipeLeft,
  children,
}) => {
  const [offsetX, setOffsetX] = useState(0);
  const [isDragging, setIsDragging] = useState(false);

  const touchStartRef = useRef<{ x: number; y: number } | null>(null);
  const axisLockRef = useRef<'none' | 'horizontal' | 'vertical'>('none');
  const lastSwipeEndedAtRef = useRef(0);

  const handleTouchStart = (e: React.TouchEvent<HTMLDivElement>) => {
    if (e.touches.length !== 1) {
      touchStartRef.current = null;
      axisLockRef.current = 'none';
      return;
    }
    const touch = e.touches[0];
    touchStartRef.current = { x: touch.clientX, y: touch.clientY };
    axisLockRef.current = 'none';
    setIsDragging(true);
  };

  const handleTouchMove = (e: React.TouchEvent<HTMLDivElement>) => {
    const start = touchStartRef.current;
    if (!start || e.touches.length !== 1) return;

    const touch = e.touches[0];
    const rawDx = touch.clientX - start.x;
    const rawDy = touch.clientY - start.y;
    const absDx = Math.abs(rawDx);
    const absDy = Math.abs(rawDy);

    if (axisLockRef.current === 'none') {
      if (absDy > 10 && absDy >= absDx) {
        axisLockRef.current = 'vertical';
        setIsDragging(false);
        return;
      }
      if (absDx > 12 && absDx > absDy * 1.25) {
        axisLockRef.current = 'horizontal';
      } else {
        return;
      }
    }

    if (axisLockRef.current !== 'horizontal') return;

    if (rawDx > 0 && !canSwipeRead) {
      setOffsetX(Math.min(24, rawDx * 0.2));
      return;
    }

    if (rawDx < 0 && !canSwipeTrash) {
      setOffsetX(-Math.min(24, absDx * 0.2));
      return;
    }

    const damped =
      absDx <= 100 ? absDx : 100 + (absDx - 100) * 0.35;
    const clamped = Math.min(MAX_SWIPE_DISTANCE_PX, damped);
    setOffsetX(rawDx > 0 ? clamped : -clamped);
  };

  const finishGesture = () => {
    const wasHorizontal = axisLockRef.current === 'horizontal';
    const finalOffset = offsetX;

    touchStartRef.current = null;
    axisLockRef.current = 'none';
    setIsDragging(false);
    setOffsetX(0);

    if (!wasHorizontal) return;
    if (Math.abs(finalOffset) > 16) {
      lastSwipeEndedAtRef.current = Date.now();
    }

    if (finalOffset > SWIPE_THRESHOLD_PX && canSwipeRead) {
      onSwipeRight();
    } else if (finalOffset < -SWIPE_THRESHOLD_PX && canSwipeTrash) {
      onSwipeLeft();
    }
  };

  const handleClickCapture = (e: React.MouseEvent<HTMLDivElement>) => {
    if (Date.now() - lastSwipeEndedAtRef.current < 280) {
      e.preventDefault();
      e.stopPropagation();
    }
  };

  const showRightAction = offsetX > 6 && canSwipeRead;
  const showLeftAction = offsetX < -6 && canSwipeTrash;
  const rightReady = offsetX > SWIPE_THRESHOLD_PX;
  const leftReady = offsetX < -SWIPE_THRESHOLD_PX;

  return (
    <div
      className="relative overflow-hidden select-none sm:select-auto"
      onTouchStart={handleTouchStart}
      onTouchMove={handleTouchMove}
      onTouchEnd={finishGesture}
      onTouchCancel={finishGesture}
      onClickCapture={handleClickCapture}
    >
      {/* Swipe Backdrop Actions */}
      {showRightAction && (
        <div
          aria-hidden="true"
          className={`absolute inset-0 flex items-center justify-start px-5 text-white transition-colors duration-150 ${
            isRead
              ? rightReady
                ? 'bg-blue-600'
                : 'bg-blue-500/90'
              : rightReady
                ? 'bg-emerald-600'
                : 'bg-emerald-500/90'
          }`}
        >
          <div
            className={`flex items-center gap-2 text-xs font-semibold tracking-wide transition-transform duration-150 ${
              rightReady ? 'scale-105' : 'scale-95 opacity-90'
            }`}
          >
            {isRead ? (
              <Mail className="h-4 w-4 shrink-0" />
            ) : (
              <MailOpen className="h-4 w-4 shrink-0" />
            )}
            <span>{isRead ? 'Mark Unread' : 'Mark Read'}</span>
          </div>
        </div>
      )}

      {showLeftAction && (
        <div
          aria-hidden="true"
          className={`absolute inset-0 flex items-center justify-end px-5 text-white transition-colors duration-150 ${
            leftReady ? 'bg-red-600' : 'bg-red-500/90'
          }`}
        >
          <div
            className={`flex items-center gap-2 text-xs font-semibold tracking-wide transition-transform duration-150 ${
              leftReady ? 'scale-105' : 'scale-95 opacity-90'
            }`}
          >
            <span>Move to Trash</span>
            <Trash2 className="h-4 w-4 shrink-0" />
          </div>
        </div>
      )}

      {/* Foreground Email Row */}
      <div
        className={
          isDragging
            ? 'relative z-10'
            : 'relative z-10 transition-transform duration-200 ease-out'
        }
        style={
          offsetX !== 0
            ? { transform: `translate3d(${offsetX}px, 0, 0)` }
            : undefined
        }
      >
        {children}
      </div>
    </div>
  );
};
