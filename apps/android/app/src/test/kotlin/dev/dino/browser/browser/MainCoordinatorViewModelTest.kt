package dev.dino.browser.browser

import dev.dino.browser.data.AppSettings
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.flow.flowOf
import kotlinx.coroutines.test.StandardTestDispatcher
import kotlinx.coroutines.test.advanceUntilIdle
import kotlinx.coroutines.test.resetMain
import kotlinx.coroutines.test.runTest
import kotlinx.coroutines.test.setMain
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test

@OptIn(ExperimentalCoroutinesApi::class)
class MainCoordinatorViewModelTest {
    private val dispatcher = StandardTestDispatcher()

    @Before
    fun setUp() {
        Dispatchers.setMain(dispatcher)
    }

    @After
    fun tearDown() {
        Dispatchers.resetMain()
    }

    @Test
    fun `completion waits for browser presentation and awaited storage success`() = runTest(dispatcher.scheduler) {
        var writes = 0
        val coordinator = MainCoordinatorViewModel(flowOf(AppSettings(loaded = true))) { writes += 1 }
        coordinator.initialize(onboardingComplete = false)
        coordinator.thresholdReached(reducedMotion = false)
        coordinator.transitionCompleted()

        assertTrue(coordinator.onboarding.value.pendingPersistence)
        assertEquals(0, writes)

        coordinator.browserPresented()
        advanceUntilIdle()

        assertEquals(1, writes)
        assertFalse(coordinator.onboarding.value.pendingPersistence)
        assertEquals(OnboardingPersistenceStatus.IDLE, coordinator.onboarding.value.persistenceStatus)
    }

    @Test
    fun `failed completion stays pending for a safe retry`() = runTest(dispatcher.scheduler) {
        var attempts = 0
        val coordinator = MainCoordinatorViewModel(flowOf(AppSettings(loaded = true))) {
            attempts += 1
            error("storage unavailable")
        }
        coordinator.initialize(onboardingComplete = false)
        coordinator.thresholdReached(reducedMotion = true)
        coordinator.transitionCompleted()
        coordinator.browserPresented()
        advanceUntilIdle()

        assertEquals(1, attempts)
        assertTrue(coordinator.onboarding.value.pendingPersistence)
        assertEquals(OnboardingPersistenceStatus.FAILED, coordinator.onboarding.value.persistenceStatus)

        coordinator.retryPendingCompletion()
        advanceUntilIdle()
        assertEquals(2, attempts)
    }

    @Test
    fun `replay retains existing durable completion`() = runTest(dispatcher.scheduler) {
        var writes = 0
        val coordinator = MainCoordinatorViewModel(flowOf(AppSettings(loaded = true, onboardingComplete = true))) { writes += 1 }
        coordinator.initialize(onboardingComplete = true)
        coordinator.replayOnboarding()
        coordinator.thresholdReached(reducedMotion = false)
        coordinator.transitionCompleted()
        coordinator.browserPresented()
        advanceUntilIdle()

        assertEquals(0, writes)
        assertFalse(coordinator.onboarding.value.pendingPersistence)
    }
}
