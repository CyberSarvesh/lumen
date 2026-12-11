---
title: Gradient Descent
concept: gradient-descent
tags: [ai, optimization]
---

Walk downhill on the [[Loss Function]] by stepping against the [[Gradient Vector]].

$$\theta \leftarrow \theta - \eta \, \nabla L(\theta)$$

- $\eta$ is the [[Learning Rate]]: too big and you overshoot, too small and you crawl.
- Needs the [[Derivative]] of the loss, which [[Backpropagation]] computes.

Questions I still have:
- Why does it sometimes get stuck?
