#[derive(Default)]
pub struct Brain {
    encoder: [[f32; 4]; 12],
    head: [[f32; 12]; 3],
    last: Option<([f32; 4], usize, f32)>,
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
    fn predict(&self, state: [f32; 4]) -> ([f32; 12], [f32; 3]) {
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
    pub fn decide(&mut self, state: [f32; 4], score: f32, roll: f32) -> usize {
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
