import type { ClipboardEvent, CSSProperties, ReactNode } from 'react';
import './ImagePasteTarget.css';

type ImagePasteTargetProps = {
  children: ReactNode;
  onImages: (files: File[]) => void;
  className?: string;
  disabled?: boolean;
  label?: string;
  style?: CSSProperties;
};

const ImagePasteTarget = ({
  children,
  onImages,
  className,
  disabled,
  label = '图片上传区，支持粘贴',
  style,
}: ImagePasteTargetProps) => {
  const handlePaste = (event: ClipboardEvent<HTMLDivElement>) => {
    const target = event.target;
    if (disabled || !(target instanceof HTMLElement) || !event.currentTarget.contains(target)
        || target.closest('input:not([type="file"]), textarea, select, [contenteditable]:not([contenteditable="false"])')) {
      return;
    }

    const clipboard = event.clipboardData;
    const files = Array.from(clipboard.files);
    const images = files.filter((file) => file.type.startsWith('image/'));
    if (!images.length) {
      for (const item of Array.from(clipboard.items)) {
        if (item.kind !== 'file' || !item.type.startsWith('image/')) continue;
        const file = item.getAsFile();
        if (file) images.push(file);
      }
    }
    if (!images.length) return;

    event.preventDefault();
    event.stopPropagation();
    onImages(images);
  };

  return (
    <div
      className={['image-paste-target', className].filter(Boolean).join(' ')}
      role="group"
      aria-label={label}
      tabIndex={disabled ? undefined : 0}
      onPaste={handlePaste}
      style={style}
    >
      {children}
    </div>
  );
};

export default ImagePasteTarget;
