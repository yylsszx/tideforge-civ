#[derive(Default)]
pub struct Brain {
    encoder: [[f32; 9]; 12],
    head: [[f32; 12]; 3],
    last: Option<([f32; 9], usize, f32)>,
    pub loss: f32,
    pub updates: u32,
}

impl Brain {
    pub fn new(random: &mut impl FnMut() -> f32) -> Self {
        let mut model = Self::default();
        for weight in model
            .encoder
            .iter_mut()
            .flatten()
            .chain(model.head.iter_mut().flatten())
        {
            *weight = random() - 0.5;
        }
        model
    }
    fn predict(&self, state: [f32; 9]) -> ([f32; 12], [f32; 3]) {
        let hidden = self.encoder.map(|row| {
            row.iter()
                .zip(state)
                .map(|(weight, input)| weight * input)
                .sum::<f32>()
                .tanh()
        });
        let values = self.head.map(|row| {
            row.iter()
                .zip(hidden)
                .map(|(weight, input)| weight * input)
                .sum()
        });
        (hidden, values)
    }
    pub fn reset_trace(&mut self) {
        self.last = None;
    }
    pub fn decide(&mut self, state: [f32; 9], score: f32, roll: f32) -> usize {
        let values = self.predict(state).1;
        let best = (0..3)
            .max_by(|left, right| values[*left].total_cmp(&values[*right]))
            .unwrap();
        if let Some((previous, action, baseline)) = self.last {
            let (hidden, old) = self.predict(previous);
            let error = (score - baseline).clamp(-1., 1.) + 0.9 * values[best] - old[action];
            self.loss = error * error;
            self.updates += 1;
            let step = 0.015 * error.clamp(-1., 1.);
            for (index, activation) in hidden.into_iter().enumerate() {
                let delta = step * self.head[action][index] * (1. - activation * activation);
                for (weight, input) in self.encoder[index].iter_mut().zip(previous) {
                    *weight += delta * input;
                }
                self.head[action][index] += step * activation;
            }
        }
        let action = if roll < 0.15 {
            (roll * 20.) as usize % 3
        } else {
            best
        };
        self.last = Some((state, action, score));
        action
    }
}

#[derive(Default)]
pub struct Forecast {
    weights: [f32; 5],
    previous: Option<[f32; 5]>,
    pub output: f32,
    pub loss: f32,
}
impl Forecast {
    pub fn observe(&mut self, features: [f32; 5], actual: f32) {
        if let Some(previous) = self.previous {
            let residual = actual - self.output;
            self.loss = residual * residual;
            for (weight, input) in self.weights.iter_mut().zip(previous) {
                *weight += 0.08 * residual * input;
            }
        }
        self.output = self
            .weights
            .iter()
            .zip(features)
            .map(|(weight, input)| weight * input)
            .sum();
        self.previous = Some(features);
    }
}

#[test]
fn regression_learns_constant() {
    let mut model = Forecast::default();
    for _ in 0..150 {
        model.observe([0., 0., 0., 0., 1.], 0.7);
    }
    assert!(model.loss < 1e-8);
}
