use super::{Person, Random, Town, World, COUNT};
impl Person {
    pub fn harvest(
        &mut self,
        home: &mut Town,
        field: &mut f32,
        tile: u8,
        time: u32,
        rng: &mut Random,
    ) {
        if time % 60 == 0 {
            self.skill[self.task] += 0.18 * (self.yield_sum - self.skill[self.task]);
            self.yield_sum = 0.;
            self.task = if rng.draw() < 0.12 {
                (rng.draw() * 3.) as usize
            } else {
                (0..3)
                    .max_by(|left, right| self.skill[*left].total_cmp(&self.skill[*right]))
                    .unwrap()
            };
        }
        if !(91..210).contains(&tile) {
            return;
        }
        let ideal = if tile < 120 {
            0
        } else if tile < 160 {
            1
        } else {
            2
        };
        let efficiency = if self.task == ideal { 1.25 } else { 0.85 };
        let harvest = efficiency
            * (0.5 + 0.5 * *field)
            * (1. + home.science / 250.)
            * if home.order == 0 { 0.032 } else { 0.021 };
        *field = (*field - harvest * 0.002).max(0.);
        self.yield_sum += harvest;
        home.intake += harvest;
        home.food = (home.food + harvest).min(500.);
    }
}
impl World {
    pub fn settle(&mut self, population: &mut [usize; COUNT]) {
        let Some(site) = (0..COUNT).find(|&index| population[index] == 0) else {
            return;
        };
        let Some(source) = (0..COUNT)
            .filter(|&index| {
                population[index] >= 180
                    && self.towns[index].food > 320.
                    && self.towns[index].wall > 0.
            })
            .max_by_key(|&index| population[index])
        else {
            return;
        };
        self.towns[source].food -= 120.;
        let inherited = self.towns[source].science * 0.7;
        let colony = &mut self.towns[site];
        colony.food = 120.;
        colony.wall = 55.;
        colony.fort = Default::default();
        colony.science = inherited;
        colony.armies = Default::default();
        colony.forecast = Default::default();
        colony.intake = 0.;
        colony.order = 0;
        colony.brain = super::Brain::new(&mut || self.rng.draw());
        for neighbor in 0..COUNT {
            self.trust[neighbor][site] = 0.;
            self.trust[site][neighbor] = 0.;
        }
        self.trust[source][site] = 0.8;
        self.trust[site][source] = 0.8;
        for person in self
            .people
            .iter_mut()
            .filter(|person| person.nation == source)
            .take(48)
        {
            person.nation = site;
            person.x = colony.x + self.rng.draw() * 12. - 6.;
            person.y = colony.y + self.rng.draw() * 12. - 6.;
            population[source] -= 1;
            population[site] += 1;
        }
    }
    pub fn market(&mut self, population: &[usize; COUNT]) {
        for field in &mut self.fields {
            *field = (*field + 0.035).min(1.);
        }
        let mut total = 0.;
        let mut food = 0.;
        let mut science = 0.;
        let mut trade = 0.;
        for (index, town) in self.towns.iter_mut().enumerate() {
            town.trade = 0.;
            if population[index] == 0 {
                town.wall = 0.;
            }
            if town.wall <= 0. {
                continue;
            }
            let size = population[index] as f32 / 240.;
            town.forecast.observe(
                [
                    size,
                    town.food / 500.,
                    town.science / 100.,
                    town.order as f32 / 2.,
                    1.,
                ],
                town.intake / 240.,
            );
            town.science = (town.science + town.intake / 600.).min(100.);
            town.intake = 0.;
            total += size;
            food += town.food / 500.;
            science += town.science / 100.;
        }
        for left in 0..COUNT {
            for right in left + 1..COUNT {
                let (first, second) = self.towns.split_at_mut(right);
                let (west, east) = (&mut first[left], &mut second[0]);
                if west.wall <= 0. || east.wall <= 0. {
                    continue;
                }
                if west.armies.iter().any(|army| army.target == Some(right))
                    || east.armies.iter().any(|army| army.target == Some(left))
                {
                    continue;
                }
                let flow = ((west.food - east.food) * 0.04).clamp(-8., 8.);
                let relation = (self.trust[left][right] + 0.012 + flow.abs() * 0.002).min(1.);
                self.trust[left][right] = relation;
                self.trust[right][left] = relation;
                if relation < 0. {
                    continue;
                }
                west.food -= flow;
                east.food += flow;
                west.trade -= flow;
                east.trade += flow;
                trade += flow.abs();
                let transfer = (west.science - east.science) * 0.025;
                west.science -= transfer;
                east.science += transfer;
            }
        }
        self.forecast.observe(
            [total / 6., food / 6., science / 6., trade / 120., 1.],
            total / 6.,
        );
    }
}

#[test]
fn settlement_conserves_people_and_food() {
    let mut world = World::new(87);
    for person in &mut world.people {
        if person.nation == 1 {
            person.nation = 0;
        }
    }
    world.towns[0].food = 400.;
    world.towns[1].food = 0.;
    world.towns[1].wall = 0.;
    let mut population = [240, 0, 120, 120, 120, 120];
    world.settle(&mut population);
    assert_eq!(population, [192, 48, 120, 120, 120, 120]);
    assert_eq!(world.towns[0].food + world.towns[1].food, 400.);
}
