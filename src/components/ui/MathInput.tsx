import React, { useState, useEffect } from 'react';
import { Input } from './input';
import { evaluateMathExpression, isMathOperation, normalizeMathExpression } from '@/lib/utils';

interface MathInputProps extends Omit<React.ComponentProps<typeof Input>, 'onChange' | 'value'> {
  value: string;
  onValueChange: (value: string) => void;
  /** Called with the normalized math expression when the user enters an operation, or undefined when they type a plain number. */
  onFormulaChange?: (formula: string | undefined) => void;
}

export function MathInput({ value, onValueChange, onFormulaChange, onBlur, onKeyDown, ...props }: MathInputProps) {
  const [localValue, setLocalValue] = useState(value);

  // Sync with parent value (e.g. when form resets)
  useEffect(() => {
    setLocalValue(value);
  }, [value]);

  const handleEvaluate = () => {
    // If it's empty, don't do anything
    if (!localValue.trim()) return;

    const result = evaluateMathExpression(localValue);
    if (!isNaN(result)) {
      if (isMathOperation(localValue)) {
        onFormulaChange?.(normalizeMathExpression(localValue));
      }
      // We only auto-format if it's actually an expression or looks like a number
      // to provide that "preview" the user wants.
      const formatted = result.toFixed(2);
      if (formatted !== localValue) {
        setLocalValue(formatted);
        onValueChange(formatted);
      }
    }
  };

  return (
    <Input
      {...props}
      value={localValue}
      onChange={(e) => {
        const next = e.target.value;
        setLocalValue(next);
        onValueChange(next);
        if (onFormulaChange) {
          onFormulaChange(isMathOperation(next) ? normalizeMathExpression(next) : undefined);
        }
      }}
      onBlur={(e) => {
        handleEvaluate();
        onBlur?.(e);
      }}
      onKeyDown={(e) => {
        if (e.key === 'Enter') {
          handleEvaluate();
          // We don't preventDefault here because it might be needed for form submission
        }
        onKeyDown?.(e);
      }}
    />
  );
}
