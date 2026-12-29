import React, { useEffect, useRef } from 'react'
import { X } from 'lucide-react'

export function Dialog({ title, close, children }) {
  const ref = useRef()
  useEffect(() => {
    const node = ref.current
    node.showModal()
    node.querySelector('[data-initial-focus]')?.focus()
    return () => node.close()
  }, [])
  return (
    <dialog
      ref={ref}
      aria-label={title}
      onCancel={close}
      onClick={(e) => {
        if (e.target === ref.current) close()
      }}
    >
      <div className="modal">
        <div className="row">
          <h2>{title}</h2>
          <button aria-label="닫기" onClick={close}>
            <X />
          </button>
        </div>
        {children}
      </div>
    </dialog>
  )
}
