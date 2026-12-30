/** Name of a formula where the text around it says it is a job or a reaction: `Titanium Carbide`, without "Reaction Formula". */
export const reactionName = (name: string | null) =>
	name?.replace(/( Reaction)? Formula$/, '') ?? 'Unknown formula';

/** The item a formula makes, when its name says it; a booster formula leaves out the item's "Pure". */
export const productName = (formula: string) =>
	/ Formula$/.test(formula) && !/ Booster /.test(formula) ? reactionName(formula) : null;
