# Session 003 — Tangent Lines, Derivatives & Learning Rate

- **Session ID:** `sess-003`
- **Date:** 2026-12-03
- **Concepts covered:** `tangent-line`, `derivative`, `learning-rate`

## Summary
Started calculus foundations for machine learning. Explored secant vs. tangent lines and evaluated $f(x) = x^2$ at $x_0 = 2$.

## Open Misconceptions Logged to Relate
1. **Derivative (`misc-deriv-value`)**: Confused the *height* of the curve $f(x_0)$ with the *slope* of its tangent line $f'(x_0)$ because for $f(x)=x^2$ at $x=2$, both $f(2)=4$ and $f'(2)=4$ happen to equal $4$.
2. **Learning Rate (`misc-lr-bigger`)**: Assumed a larger step size $\eta$ always reaches the minimum faster, without accounting for overshoot and divergence when $\eta$ exceeds $\frac{2}{L}$.

## Next Focus
Revisit `derivative` in the **Function Plotter** at points where $f(x_0) \neq f'(x_0)$ (such as $x_0 = 1$ or $x_0 = -1.5$), resolve the misconception, then bridge directly to **Gradient Descent**.
