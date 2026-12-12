"use client";

import { useFormStatus } from "react-dom";
import { BrandLearningLoader } from "../../../components/brand-learning-loader";

export function SubmitButton() {
  const { pending } = useFormStatus();

  return (
    <>
      <button type="submit" disabled={pending} aria-busy={pending}>
        {pending ? "Adding your brand…" : "Add brand"}
      </button>
      <BrandLearningLoader active={pending} />
    </>
  );
}
