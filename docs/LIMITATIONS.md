# Dhwani Phase 2 limitations

These results are an early prototype evaluation. They should not be presented
as field validation or as a production-ready failure predictor.

1. **Synthetic data only.** Every Phase 2 result comes from the repository's
   seeded    simulator. No real bearing, pump, microphone, or factory data was
   evaluated in Phase 2.
2. **The simulated fault matches a scorer feature by construction.** The
   simulator injects periodic outer-race impacts at the exact BPFO frequency.
   The scorer receives BPFO metadata and measures envelope energy at BPFO and
   its harmonics. This alignment makes the task easier and is not an
   independent test of whether Dhwani can discover an unknown real fault
   frequency.
3. **RMS is a weak comparator.** The baseline is a one-sided standardized
   change in RMS alone. Dhwani uses seven features and fuses Mahalanobis
   distance with an autoencoder. Beating this comparator does not establish
   superiority over stronger condition-monitoring methods.
4. **Autoencoder convergence warnings occurred.** Several scikit-learn
   `MLPRegressor` fits reported LBFGS abnormal termination before the
   protocol's 500-iteration limit. The committed evaluation used the returned
   model parameters and did not tune after seeing test results. Treat the
   autoencoder component and fused-score result with this caveat; any
   optimizer or feature change needs a separately approved experiment.
5. **The false-alarm denominator differs from the deck.** Each seed held out
   8 machines, including only 5 non-fault machines. Reported false alarms are
   counts out of those 8, averaged over 20 regenerated seeds; this is not the
   deck's `1 of 20` versus `6 of 20` measure. One non-fault false alarm also
   changes a single seed's non-fault subset count by 1/5.

The full metric definitions and results are in
[`EVALUATION_PROTOCOL.md`](./EVALUATION_PROTOCOL.md) and
[`results/phase2_summary.md`](./results/phase2_summary.md).

## Real-data validation

NASA IMS Set 2 was downloaded and inspected; it spans about 6.8 days, which
fails the Phase 3 protocol's 14-day baseline requirement, so no real-data
scoring was run. Any later real-data check will be a separately labelled
exploratory analysis with a pre-declared amendment.
